import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Gauge, Globe, HelpCircle, Laptop, Lightbulb, type LucideIcon, RefreshCw, Router, Smartphone, Tv, Wifi, X } from "lucide-react";
import type { NetworkDevice, NetworkDeviceKind, NetworkOverview } from "@mirror-dashboard/shared";
import { editNetworkDevice, fetchNetwork, scanNetworkNow, testSpeedNow } from "../api";
import { SpeedChart } from "./SpeedChart";
import { agoText, branchColumns, deviceName, groupDevices, KIND_LABELS, speedText, speedVerdict, splitColumns } from "./networkText";

const KIND_ICONS: Record<NetworkDeviceKind, LucideIcon> = { phone: Smartphone, computer: Laptop, tv: Tv, home: Lightbulb, other: HelpCircle };
const LINE = "bg-amb-muted opacity-40";

export function NetworkPanel() {
  const [data, setData] = useState<NetworkOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const show = useCallback((request: Promise<NetworkOverview>) => request
    .then((next) => { setData(next); setError(null); setNow(new Date()); })
    .catch((err: Error) => setError(err.message)), []);

  // Quick while a scan or test is running, so its result appears as it lands.
  const busy = Boolean(data?.scanning || data?.testing);
  useEffect(() => {
    void show(fetchNetwork());
    const timer = window.setInterval(() => void show(fetchNetwork()), busy ? 2000 : 30_000);
    return () => window.clearInterval(timer);
  }, [show, busy]);

  const device = data?.devices.find((entry) => entry.mac === selected);

  return (
    <div className="flex h-full min-h-0 flex-col gap-5">
      <div className="flex shrink-0 items-center justify-between gap-6">
        <h1 className="flex items-center gap-3 font-display text-5xl text-amb-ink"><Wifi className="h-9 w-9" />Network</h1>
        {error && <p className="text-xl font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
      </div>
      {!data && !error && <p className="text-2xl text-amb-muted">Loading the network...</p>}
      {data && (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_420px] gap-5">
          <NetworkMap data={data} now={now} onPick={setSelected} onScan={() => void show(scanNetworkNow())} />
          <SpeedCard data={data} now={now} onTest={() => void show(testSpeedNow())} />
        </div>
      )}
      {device && (
        <DeviceSheet
          key={device.mac}
          device={device}
          now={now}
          onClose={() => setSelected(null)}
          onSave={async (edit) => { await show(editNetworkDevice(device.mac, edit)); setSelected(null); }}
        />
      )}
    </div>
  );
}

/** Internet, then the router, then a branch for each kind of device. */
function NetworkMap({ data, now, onPick, onScan }: { data: NetworkOverview; now: Date; onPick: (mac: string) => void; onScan: () => void }) {
  const groups = groupDevices(data.devices);
  const columns = branchColumns(groups.map((group) => group.devices.length));
  const online = data.devices.filter((device) => device.online).length;
  const down = data.online === false;
  return (
    <section className="flex min-h-0 flex-col rounded-[28px] border border-amb-border bg-amb-card p-6">
      <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-6">
        <div>
          <p className="text-2xl font-semibold text-amb-ink">{online} connected now</p>
          <p className="mt-1 text-lg text-amb-muted">{data.lastScanAt ? `Checked ${agoText(data.lastScanAt, now)}` : data.scanning ? "Looking for devices..." : "Not checked yet"}</p>
          {data.scanError && <p className="mt-1 text-lg font-semibold text-amber-800 dark:text-amber-300">{data.scanError}</p>}
        </div>
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-4 rounded-full bg-amb-well px-6 py-3">
            <Globe className={`h-9 w-9 ${down ? "text-rose-700 dark:text-rose-300" : "text-amb-ink"}`} />
            <span>
              <span className="block text-xl font-semibold text-amb-ink">Internet</span>
              <span className={`block text-lg ${down ? "font-semibold text-rose-700 dark:text-rose-300" : "text-amb-muted"}`}>{down ? "Not answering" : data.online ? "Working" : "Checking..."}</span>
            </span>
          </div>
          {down
            ? <div className="flex h-9 items-center"><X className="h-7 w-7 text-rose-700 dark:text-rose-300" aria-hidden /></div>
            : <div className={`h-9 w-0.5 ${LINE}`} />}
          <div className="flex items-center gap-4 rounded-2xl bg-amb-accent px-6 py-3 text-amb-accent-ink">
            <Router className="h-9 w-9" />
            <span>
              <span className="block text-xl font-semibold">Router</span>
              {data.gateway && <span className="block text-lg">{data.gateway}</span>}
            </span>
          </div>
        </div>
        <button type="button" onClick={onScan} disabled={data.scanning} className="flex min-h-14 items-center gap-3 justify-self-end rounded-2xl bg-amb-well px-5 text-xl font-semibold text-amb-ink active:scale-95 disabled:opacity-60">
          <RefreshCw className={`h-6 w-6 ${data.scanning ? "animate-spin" : ""}`} />{data.scanning ? "Looking..." : "Look again"}
        </button>
      </div>

      {groups.length > 0 && <div className={`mx-auto h-6 w-0.5 shrink-0 ${LINE}`} />}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="grid" style={{ gridTemplateColumns: columns.map((count) => `minmax(0, ${count}fr)`).join(" ") }}>
          {groups.map((group, index) => {
            const Icon = KIND_ICONS[group.kind];
            return (
              <div key={group.kind} className="relative px-2">
                {/* The line across the top runs from the first branch's middle to the last one's. */}
                {groups.length > 1 && <div className={`absolute top-0 h-0.5 ${LINE} ${index === 0 ? "left-1/2 right-0" : index === groups.length - 1 ? "left-0 right-1/2" : "inset-x-0"}`} />}
                <div className={`mx-auto h-5 w-0.5 ${LINE}`} />
                <div className="flex items-center justify-center gap-2 text-center text-lg font-semibold leading-tight text-amb-ink">
                  <Icon className="h-6 w-6 shrink-0" />{group.label}
                </div>
                <p className="mb-3 text-center text-base text-amb-muted">{group.online} of {group.devices.length} connected</p>
                <div className="grid gap-x-3" style={{ gridTemplateColumns: `repeat(${columns[index]}, minmax(0, 1fr))` }}>
                  {splitColumns(group.devices, columns[index]).map((column) => (
                    <div key={column[0].mac} className="flex flex-col gap-2 pb-2 pl-5">
                      {column.map((device, row) => (
                        <DeviceTile key={device.mac} device={device} last={row === column.length - 1} now={now} onPick={onPick} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/** One device, tied to its branch's line on the left. */
function DeviceTile({ device, last, now, onPick }: { device: NetworkDevice; last: boolean; now: Date; onPick: (mac: string) => void }) {
  return (
    <div className="relative">
      <div className={`absolute -left-4 top-1/2 h-0.5 w-4 ${LINE}`} />
      <div className={`absolute -left-4 -top-2 w-0.5 ${LINE} ${last ? "bottom-1/2" : "bottom-0"}`} />
      <button
        type="button"
        onClick={() => onPick(device.mac)}
        className={`flex min-h-16 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left active:scale-[0.98] ${device.online ? "bg-amb-well" : "border border-dashed border-amb-muted"}`}
      >
        <span className={`h-3 w-3 shrink-0 rounded-full ${device.online ? "bg-emerald-600 dark:bg-emerald-400" : "border-2 border-amb-muted"}`} />
        <span className="min-w-0">
          <span className={`line-clamp-2 break-words text-lg font-semibold leading-tight ${device.online ? "text-amb-ink" : "text-amb-muted"}`}>{deviceName(device)}</span>
          <span className="block truncate text-base text-amb-muted">{device.online ? device.ip : `Left ${agoText(device.lastSeen, now)}`}</span>
        </span>
      </button>
    </div>
  );
}

function SpeedCard({ data, now, onTest }: { data: NetworkOverview; now: Date; onTest: () => void }) {
  const latest = data.speeds[data.speeds.length - 1];
  return (
    <aside className="flex min-h-0 flex-col overflow-y-auto overscroll-contain rounded-[28px] border border-amb-border bg-amb-card p-6">
      <h2 className="text-2xl font-semibold text-amb-ink">Internet speed</h2>
      {latest ? (
        <>
          <p className="mt-4 flex items-baseline gap-3 text-amb-ink"><span className="font-display text-8xl leading-none">{speedText(latest.downMbps)}</span><span className="text-2xl">Mbps down</span></p>
          <p className="mt-3 text-xl font-semibold text-amb-ink">{speedVerdict(latest.downMbps)}</p>
          <dl className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-amb-well p-4"><dt className="text-lg text-amb-muted">Upload</dt><dd className="text-2xl font-semibold text-amb-ink">{speedText(latest.upMbps)} Mbps</dd></div>
            <div className="rounded-2xl bg-amb-well p-4"><dt className="text-lg text-amb-muted">Response time</dt><dd className="text-2xl font-semibold text-amb-ink">{Math.round(latest.pingMs)} ms</dd></div>
          </dl>
          <h3 className="mt-6 text-xl font-semibold text-amb-ink">Download this week</h3>
          <SpeedChart speeds={data.speeds} now={now} />
        </>
      ) : (
        <p className="mt-3 text-lg text-amb-muted">No test yet. The first one runs a minute or two after the dashboard starts.</p>
      )}
      <div className="mt-auto pt-5">
        {data.speedError && <p className="mb-2 text-lg font-semibold text-amber-800 dark:text-amber-300">{data.speedError}</p>}
        <p className="mb-3 text-lg text-amb-muted">{latest && `Tested ${agoText(latest.measuredAt, now)}. `}Measured over this screen's own Wi-Fi, so newer phones and laptops may get more.</p>
        <button type="button" onClick={onTest} disabled={data.testing} className="flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-amb-accent text-xl font-bold text-amb-accent-ink active:scale-95 disabled:opacity-60">
          <Gauge className="h-6 w-6" />{data.testing ? "Testing, about 20 seconds..." : "Test speed now"}
        </button>
      </div>
    </aside>
  );
}

function DeviceSheet({ device, now, onClose, onSave }: { device: NetworkDevice; now: Date; onClose: () => void; onSave: (edit: { name: string; kind: NetworkDeviceKind }) => Promise<void> }) {
  const [name, setName] = useState(device.name ?? "");
  const [kind, setKind] = useState(device.kind);
  const changed = name.trim() !== (device.name ?? "") || kind !== device.kind;
  const rows: Array<[string, string]> = [
    ["Now", device.online ? "Connected" : `Left ${agoText(device.lastSeen, now)}`],
    ["Address", device.ip],
    ["Hardware address", device.privateAddress ? `${device.mac} (private, usually a phone, tablet or laptop)` : device.mac],
    ["First seen", new Date(device.firstSeen).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })]
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (changed) void onSave({ name, kind });
  }

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-slate-900/70 p-10" onClick={onClose}>
      <form onSubmit={submit} className="flex max-h-full w-full max-w-4xl flex-col gap-6 overflow-y-auto rounded-[28px] bg-amb-sheet p-8" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-6">
          <h2 className="min-w-0 truncate font-display text-4xl text-amb-ink">{deviceName(device)}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amb-well text-amb-ink active:scale-95"><X className="h-7 w-7" /></button>
        </div>
        <dl className="grid grid-cols-[200px_minmax(0,1fr)] gap-x-4 gap-y-2 text-xl">
          {rows.map(([label, value]) => (
            <div key={label} className="contents"><dt className="text-amb-muted">{label}</dt><dd className="font-semibold text-amb-ink">{value}</dd></div>
          ))}
        </dl>
        <label className="text-xl font-semibold text-amb-ink">
          Name
          <input value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="Kitchen TV, Luna's tablet..." className="mt-2 min-h-14 w-full rounded-2xl border border-amb-border bg-amb-well px-4 text-xl font-normal text-amb-ink placeholder:text-amb-muted" />
        </label>
        <div className="grid grid-cols-5 gap-3">
          {(Object.keys(KIND_LABELS) as NetworkDeviceKind[]).map((option) => {
            const Icon = KIND_ICONS[option];
            return (
              <button key={option} type="button" aria-pressed={kind === option} onClick={() => setKind(option)} className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl px-2 text-center text-lg font-semibold leading-tight active:scale-95 ${kind === option ? "bg-amb-accent text-amb-accent-ink" : "bg-amb-well text-amb-ink"}`}>
                <Icon className="h-7 w-7" />{KIND_LABELS[option]}
              </button>
            );
          })}
        </div>
        <button type="submit" disabled={!changed} className="min-h-14 rounded-2xl bg-amb-accent text-xl font-bold text-amb-accent-ink active:scale-95 disabled:opacity-40">Save</button>
      </form>
    </div>
  );
}
