import crypto from "node:crypto";
import Parser from "rss-parser";
import type { NewsArticle } from "@mirror-dashboard/shared";
import { getSettings } from "./settings.js";

// Feeds advertise images in several competing ways; ask for all of them and
// take whichever the publisher actually used.
const parser = new Parser({
  customFields: {
    item: [
      ["media:content", "mediaContent", { keepArray: true }],
      ["media:thumbnail", "mediaThumbnail", { keepArray: true }]
    ]
  }
});

type FeedItemWithMedia = {
  enclosure?: { url?: string; type?: string };
  mediaContent?: Array<{ $?: { url?: string; medium?: string; type?: string } }>;
  mediaThumbnail?: Array<{ $?: { url?: string } }>;
  "content:encoded"?: string;
  content?: string;
  contentSnippet?: string;
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  hellip: "…", mdash: "—", ndash: "–",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”"
};

/**
 * Feed titles arrive with HTML entities in them - publishers routinely emit
 * &#8217; for an apostrophe - and React escapes on render, so without this the
 * raw entity shows up on the wall display.
 */
function decodeEntities(value: string): string {
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match)
    .trim();
}

function extractImage(item: FeedItemWithMedia): string | null {
  if (item.enclosure?.url && (item.enclosure.type || "").startsWith("image")) {
    return item.enclosure.url;
  }
  const thumb = item.mediaThumbnail?.[0]?.$?.url;
  if (thumb) return thumb;
  const media = item.mediaContent?.find(
    (entry) => entry.$?.medium === "image" || (entry.$?.type || "").startsWith("image")
  )?.$?.url;
  if (media) return media;
  // Last resort: the first <img> in the rendered body.
  const html = item["content:encoded"] || item.content || "";
  return /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1] || null;
}

const SUMMARY_LENGTH = 420;

/** The feed's opening lines, cut at a sentence where one ends in reach; null when they only repeat the title. */
export function summaryOf(snippet: string | undefined, title: string): string | null {
  const text = decodeEntities((snippet ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  if (!text || text === title) return null;
  if (text.length <= SUMMARY_LENGTH) return text;
  const cut = text.slice(0, SUMMARY_LENGTH);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return sentence > SUMMARY_LENGTH / 3 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

// Kept so a dropped connection shows the last real stories, never invented ones.
let lastArticles: NewsArticle[] = [];

export async function getNews(): Promise<NewsArticle[]> {
  const settings = await getSettings();
  const articles: NewsArticle[] = [];

  for (const feedUrl of settings.rssFeeds.slice(0, 6)) {
    try {
      const feed = await parser.parseURL(feedUrl);
      for (const item of feed.items.slice(0, 5)) {
        const link = item.link || feedUrl;
        const title = decodeEntities(item.title || "Untitled article");
        articles.push({
          id: crypto.createHash("sha1").update(link).digest("hex"),
          title,
          source: decodeEntities(feed.title || new URL(feedUrl).hostname),
          link,
          publishedAt: item.isoDate || item.pubDate,
          imageUrl: extractImage(item as FeedItemWithMedia),
          summary: summaryOf(item.contentSnippet || item.summary, title)
        });
      }
    } catch (error) {
      console.warn(`RSS feed unavailable (${feedUrl}):`, error);
    }
  }

  if (articles.length) lastArticles = articles.sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || ""))).slice(0, 8);
  return lastArticles;
}

export async function getNewsProviderStatus() {
  const settings = await getSettings();
  return {
    provider: "rss",
    configured: settings.rssFeeds.length > 0,
    message: "RSS reader enabled; the last stories are kept when feeds cannot be reached."
  };
}

