import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { erc20Abi, formatUnits, isAddress, parseUnits, zeroAddress, type Abi, type Address, type Hash } from "viem";
import { RefreshButton } from "../components/ui/refresh-button";
import { chain, publicClient, writeContract } from "../lib/chain";
import { errorMessage } from "../lib/format";
import { gdAddress, useGdBalance } from "../lib/goodbuild/gooddollar";
import { useRead } from "../lib/hooks";
import { templateImage } from "../lib/templateImage";
import { useWallet } from "../lib/useWallet";
import { shortAddress } from "../lib/utils";
import { HEADING, INTRO, NAME } from "../product/copy";

export interface Field {
  key: string;
  label: string;
  kind: "gd" | "number" | "text" | "long" | "pick" | "address";
  hint?: string;
  /** What the field starts with. */
  start?: string;
  /** For "pick": [value, label]. */
  options?: [string, string][];
}

/** Reads the sheet's fields, and says in plain words what is wrong with one. */
export class Form {
  constructor(private readonly values: Record<string, string>) {}
  raw(key: string) { return (this.values[key] ?? "").trim(); }
  text(key: string) {
    const value = this.raw(key);
    if (!value || new TextEncoder().encode(value).length > 96) throw new Error("Write something short, up to about 90 letters.");
    return value;
  }
  long(key: string) {
    const value = this.raw(key);
    if (!value || new TextEncoder().encode(value).length > 280) throw new Error("Write something, up to about 270 letters.");
    return value;
  }
  int(key: string) {
    if (!/^\d{1,15}$/.test(this.raw(key))) throw new Error("Enter a whole number.");
    return BigInt(this.raw(key));
  }
  gd(key: string) {
    if (!/^\d{1,12}(\.\d{1,18})?$/.test(this.raw(key)) || !Number(this.raw(key))) throw new Error("Enter an amount of G$ above zero.");
    return parseUnits(this.raw(key), 18);
  }
  address(key: string): Address {
    if (!isAddress(this.raw(key), { strict: false })) throw new Error("That address isn’t right. Copy it again and paste it here.");
    return this.raw(key) as Address;
  }
}

/** One thing a person can do. */
export interface Act {
  label: string;
  done: string;
  method: string;
  args?: (form: Form) => readonly unknown[] | Promise<readonly unknown[]>;
  fields?: Field[];
  /** G$ this moves out of the person's wallet. */
  spend?: bigint | ((form: Form) => bigint);
  say?: string;
  /** Goes straight to the wallet, for moves in a game. */
  quick?: boolean;
  after?: () => void;
  /** In an app that shows one record at a time: go to the newest one afterwards. */
  fresh?: boolean;
}

export interface Card {
  id: string;
  title: string;
  note?: string;
  value?: string;
  tag?: string;
  tone?: "good" | "warn";
  bar?: number;
  art?: ReactNode;
  /** Anything else for this row, such as a link to send. */
  more?: ReactNode;
  acts?: (Act | false | undefined)[];
}

export interface View {
  scene: ReactNode;
  stats: [label: string, value: string][];
  title: string;
  text: string;
  acts?: (Act | false | undefined)[];
  list?: { title: string; empty: string; cards: Card[] };
  extra?: ReactNode;
}

export interface Ctx<D> {
  d: D;
  me: Address;
  /** True when a wallet is connected. */
  signed: boolean;
  /** True for the person who published this app. */
  boss: boolean;
  /** Celo's clock in seconds, moving with the page. */
  now: number;
  /** 0 for the newest records, 1 for the page before them, and so on. Only the list turns pages. */
  back: number;
  go: (act: Act) => void;
  /** The record a person picked to look at, by number, for an app that shows one of several. A view runs twice when the
   *  list turns pages, so it can't keep state of its own. */
  chosen?: bigint;
  choose: (id: bigint) => void;
}

export type Part = "words" | "scene" | "stats" | "next" | "extra" | "list" | "how" | "picture";

export interface Product<D> {
  address?: Address;
  abi: Abi;
  icon: LucideIcon;
  how: string[];
  /** at is how many pages back, or for a picked app the number of the record to show, with 0 for the newest. */
  load: (user: Address, at: bigint) => Promise<D>;
  /** Shows one record at a time, such as a bill or an event. A link ending in #no=3 opens number 3. */
  picked?: boolean;
  sample: D;
  view: (ctx: Ctx<D>) => View;
  /** This app's own page: named zones from top to bottom, and what goes in each. styles.css draws them. */
  layout: [zone: string, parts: Part[]][];
}

export const DAY = 86400;
export const same = (a?: string, b?: string) => Boolean(a && b && a !== zeroAddress && a.toLowerCase() === b.toLowerCase());
export const none = (a: string) => a === zeroAddress;
export const gd = (value: bigint) => {
  const [whole, part] = formatUnits(value, 18).split(".");
  const cents = part?.slice(0, 2).replace(/0+$/, "");
  return BigInt(whole).toLocaleString("en-NG") + (cents ? "." + cents : "") + " G$";
};
export const G = (n: number) => parseUnits(String(n), 18);
export const who = (person: string, me: string) => same(person, me) ? "You" : shortAddress(person as Address);
export const many = (n: number | bigint, one: string, more = one + "s") => n + " " + (Number(n) === 1 ? one : more);
/** How long until a time on Celo's clock: "2d 4h", "12m 05s". */
export function left(until: number | bigint, now: number) {
  const s = Math.max(0, Math.floor(Number(until) - now));
  if (s >= DAY) return Math.floor(s / DAY) + "d " + Math.floor((s % DAY) / 3600) + "h";
  if (s >= 3600) return Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
  return Math.floor(s / 60) + "m " + String(s % 60).padStart(2, "0") + "s";
}
/** Stand-in people and a stand-in clock for the example shown before the app is live. */
export const P = (n: number) => ("0x" + (0x1f3a + n * 0x2b17).toString(16).padStart(4, "0").slice(-4).repeat(10)) as Address;
export const T = 1800000000n;
export const day = (at: number | bigint) => new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" }).format(Number(at) * 1000);

/** "CircleIsFull" as a contract says it, "Circle is full." as a person reads it. */
function plain(error: unknown): string {
  let at = error as { cause?: unknown; data?: { errorName?: string } } | undefined;
  for (let i = 0; at && i < 8; i++) {
    const name = at.data?.errorName;
    if (name && !/^(Error|Panic|ERC|Safe)/.test(name)) {
      const words = name.replace(/([A-Z])/g, " $1").trim().toLowerCase();
      return words[0].toUpperCase() + words.slice(1) + ".";
    }
    if (name?.includes("Insufficient")) return "You don’t have enough G$ for this.";
    at = at.cause as typeof at;
  }
  return errorMessage(error);
}

/** One drawing out of the app's picture, which can hold several in a grid. at counts from the top left. */
export function Pic({ at = 0, grid: [cols, rows], label, turn = 0, flip }: { at?: number; grid: [number, number]; label?: string; /** Degrees round the colour wheel, so two of the same drawing can differ. */ turn?: number; flip?: boolean }) {
  const place = (i: number, of: number) => (of > 1 ? i / (of - 1) * 100 : 0) + "%";
  return <i className="pic" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} style={{ aspectRatio: templateImage.width / cols / (templateImage.height / rows), backgroundSize: cols * 100 + "% " + rows * 100 + "%",
    backgroundPosition: place(at % cols, cols) + " " + place(Math.floor(at / cols) % rows, rows), filter: turn ? "hue-rotate(" + turn + "deg)" : undefined, transform: flip ? "scaleX(-1)" : undefined }} />;
}

/** Opens the phone's share menu, or copies when there isn't one. */
export function SendLink({ label, text, url }: { label: string; text: string; url: string }) {
  const [said, setSaid] = useState("");
  return <button type="button" className="chip" onClick={() => {
    const copy = () => navigator.clipboard.writeText(text + " " + url).then(() => setSaid("Copied"), () => setSaid("Couldn’t copy"));
    if (navigator.share) navigator.share({ text, url }).catch((error) => { if (error?.name !== "AbortError") void copy(); });
    else void copy();
  }}>{said || label}</button>;
}

/** Paper bits from the middle of the screen when something lands on Celo. */
function celebrate() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (let i = 0; i < 26; i++) {
    const bit = document.createElement("i");
    bit.className = "bit";
    bit.style.background = i % 3 ? "var(--accent)" : "var(--spark)";
    (document.querySelector("dialog[open]") ?? document.body).append(bit);
    const turn = (i / 26) * Math.PI * 2;
    const reach = 90 + (i * 37) % 120;
    bit.animate([
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: "translate(" + Math.cos(turn) * reach + "px," + (Math.sin(turn) * reach + 60) + "px) rotate(" + i * 60 + "deg) scale(.4)", opacity: 0 },
    ], { duration: 900 + (i % 5) * 90, easing: "cubic-bezier(.15,.8,.4,1)" }).onfinish = () => bit.remove();
  }
}

type Sheet = { act: Act; stage: "form" | "wait" | "done"; note?: string; error?: string; hash?: Hash };

export function Studio<D extends { time: bigint }>({ product }: { product: Product<D> }) {
  const wallet = useWallet();
  const { balance, formatted } = useGdBalance();
  const { address } = product;
  const me = wallet.account ?? zeroAddress;
  const [tick, setTick] = useState(() => Date.now());
  const [sheet, setSheet] = useState<Sheet>();
  const [hint, setHint] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [back, setBack] = useState(0);
  const [chosen, choose] = useState<bigint>();
  const [pick, setPick] = useState(() => product.picked ? Number(/^#no=([0-9]{1,9})$/.exec(location.hash)?.[1] ?? 0) : 0);
  const read = useRead(async () => ({ d: await product.load(me, BigInt(pick)), at: Date.now(), boss: same(await publicClient.readContract({
    address: address!, abi: product.abi, functionName: "publisher", authorizationList: undefined }) as string, me) }), [me, pick], Boolean(address));
  const older = useRead(() => product.load(me, BigInt(back)), [me, back], Boolean(address) && back > 0);

  useEffect(() => {
    const timer = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!hint) return;
    const timer = setTimeout(() => setHint(""), 3500);
    return () => clearTimeout(timer);
  }, [hint]);
  useEffect(() => {
    const box = dialog.current;
    if (sheet && box && !box.open) box.showModal();
    if (!sheet && box?.open) box.close();
    if (box && !("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (event: MouseEvent) => {
        const r = box.getBoundingClientRect();
        if (event.target === box && (event.clientY < r.top || event.clientY > r.bottom || event.clientX < r.left || event.clientX > r.right)) box.close();
      };
      box.addEventListener("click", outside);
      return () => box.removeEventListener("click", outside);
    }
  }, [sheet]);

  const live = Boolean(address && read.data);
  const d = read.data?.d ?? product.sample;
  const now = Number(d.time) + Math.max(0, Math.floor((tick - (read.data?.at ?? tick)) / 1000));

  function go(act: Act) {
    if (!address) return setHint("This opens when your app is live.");
    if (!read.data) return setHint("One moment, still reading Celo.");
    if (!wallet.account) return void wallet.connect();
    if (wallet.wrongNetwork) return void wallet.switchNetwork();
    if (busy.current) return setHint("Finish the last step first.");
    setSheet({ act, stage: "form" });
    if (act.quick) void send(act, new Form({}));
  }

  async function send(act: Act, form: Form) {
    if (busy.current || !address || !wallet.account) return;
    busy.current = true;
    try {
      const args = await (act.args?.(form) ?? []);
      const spend = typeof act.spend === "function" ? act.spend(form) : act.spend ?? 0n;
      if (spend && balance !== null && balance < spend) throw new Error("You need " + gd(spend) + " for this. You have " + gd(balance) + ".");
      if (spend && gdAddress) {
        const allowed = await publicClient.readContract({ address: gdAddress, abi: erc20Abi, functionName: "allowance", args: [wallet.account, address], authorizationList: undefined });
        if (allowed < spend) {
          setSheet({ act, stage: "wait", note: "Step 1 of 2: allow " + gd(spend) + " in your wallet." });
          const ok = await writeContract({ address: gdAddress, abi: erc20Abi, functionName: "approve", args: [address, spend] });
          if (ok.status !== "success") throw new Error("The G$ approval didn’t go through.");
          setSheet({ act, stage: "wait", note: "Step 2 of 2: confirm in your wallet." });
        } else setSheet({ act, stage: "wait", note: "Confirm in your wallet." });
      } else setSheet({ act, stage: "wait", note: "Confirm in your wallet." });
      const receipt = await writeContract({ address, abi: product.abi, functionName: act.method, args });
      if (receipt.status !== "success") throw new Error("Celo didn’t accept this one. Try again.");
      act.after?.();
      if (act.fresh) setPick(0);
      setSheet({ act, stage: "done", hash: receipt.transactionHash });
      celebrate();
    } catch (error) {
      setSheet({ act, stage: "form", error: plain(error) });
    } finally {
      busy.current = false;
    }
  }

  async function share() {
    const url = location.href.split("#")[0];
    try {
      if (navigator.share) await navigator.share({ title: NAME, text: HEADING, url });
      else { await navigator.clipboard.writeText(url); setHint("Link copied."); }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setHint("Copy the link from your address bar.");
    }
  }

  const ctx = { me: read.data ? me : P(1), signed: Boolean(wallet.account), boss: Boolean(read.data?.boss), now, go, chosen, choose };
  const view = product.view({ ...ctx, d, back: 0 });
  const pages = "pages" in d && typeof d.pages === "bigint" ? Number(d.pages) : 1;
  /** Which page is showing, with 0 for the newest. */
  const page = product.picked ? (pick && pick < pages ? pages - pick : 0) : back;
  const turn = (to: number) => product.picked ? setPick(to ? pages - to : 0) : setBack(to);
  const list = back && older.data ? product.view({ ...ctx, d: older.data, back }).list : view.list;
  const Icon = product.icon;
  const buttons = (acts: View["acts"], small = false) => acts?.filter((a): a is Act => Boolean(a)).map((act, i) =>
    <button key={act.label} type="button" className={small ? "chip" : i ? "second" : "first"} onClick={() => go(act)}>{act.label}</button>);

  const parts: Record<Part, ReactNode> = {
    words: <div className="words"><h1>{HEADING}</h1><p>{INTRO}</p></div>,
    scene: <div className="scene">{view.scene}</div>,
    stats: <dl className="stats">{view.stats.map(([label, value], i) =>
      <div key={label}><dt>{label}</dt><dd data-testid={i === 0 && live ? "live-metric" : undefined}>{value}</dd></div>)}</dl>,
    next: <section className="next" id="next" aria-labelledby="next-title">
      <h2 id="next-title">{view.title}</h2>
      <p className="tell">{view.text}</p>
      {live && !wallet.account ? <button type="button" className="first" disabled={wallet.connecting} onClick={() => void wallet.connect()}>{wallet.connecting ? "Check your wallet…" : "Connect wallet"}</button>
        : wallet.wrongNetwork ? <button type="button" className="first" onClick={() => void wallet.switchNetwork()}>Switch to {wallet.networkName}</button>
        : <div className="acts">{buttons(view.acts)}</div>}
      {wallet.error && <p className="bad" role="alert">{wallet.error}</p>}
      {!address ? <p className="small">Example data. Yours starts empty when your app is live.</p>
        : read.error ? <div className="bad" role="alert">Celo is slow to answer. <button type="button" className="chip" onClick={() => void read.refresh()}>Try again</button></div>
        : !read.data ? <p className="small" role="status">Reading Celo…</p>
        : <p className="small">{wallet.account && formatted ? "You have " + formatted + " G$ " : "Live from Celo "}<RefreshButton read={read} label="Refresh" /></p>}
    </section>,
    extra: view.extra,
    list: list && <section className="list" aria-labelledby="list-title" aria-busy={back > 0 && older.loading}>
      <h2 id="list-title">{list.title}</h2>
      {list.cards.length ? <ul>{list.cards.map((card) => <li key={card.id} className={card.art ? "has-art" : undefined}>
        {card.art && <div className="art">{card.art}</div>}
        <div className="body">
          <div className="line"><strong>{card.title}</strong>{card.value && <b>{card.value}</b>}</div>
          {(card.note || card.tag) && <div className="meta">{card.tag && <span className={"tag " + (card.tone ?? "")}>{card.tag}</span>}{card.note}</div>}
          {card.bar !== undefined && <div className="bar"><i style={{ width: Math.min(100, Math.max(0, card.bar * 100)) + "%" }} /></div>}
          {card.acts?.some(Boolean) && <div className="acts row">{buttons(card.acts, true)}</div>}
          {card.more}
        </div>
      </li>)}</ul> : <p className="empty">{back ? "Nothing on this page. Try an older one." : list.empty}</p>}
      {back > 0 && older.error && <p className="bad" role="alert">Celo is slow to answer. Try again.</p>}
      {pages > 1 && <nav className="pages" aria-label="More pages">
        <button type="button" className="chip" disabled={!page} onClick={() => turn(page - 1)}>Newer</button>
        <span role="status">{page + 1} of {pages}</span>
        <button type="button" className="chip" disabled={page + 1 >= pages} onClick={() => turn(page + 1)}>Older</button>
      </nav>}
    </section>,
    picture: templateImage.src ? <div className="picture" role="img" aria-label={templateImage.alt} /> : null,
    how: <details className="how"><summary>How it works</summary><ol>{product.how.map((step) => <li key={step}>{step}</li>)}</ol></details>,
  };

  return <div className="app" style={{ "--art": "url(" + templateImage.src + ")", "--shape": templateImage.width / templateImage.height } as CSSProperties}>
    <a className="skip" href="#next">Skip to your next step</a>
    <header>
      <div className="brand"><span><Icon size={19} aria-hidden /></span>{NAME}</div>
      <div className="tools">
        <button type="button" className="chip" aria-label="Share link" onClick={() => void share()}>Share</button>
        {wallet.account && <button type="button" className="chip" aria-label="Disconnect wallet" onClick={() => void wallet.disconnect()}>{shortAddress(wallet.account)}</button>}
      </div>
    </header>
    <main>{product.layout.map(([zone, names]) => <div key={zone} className={"zone " + zone}>{names.map((name) => <Fragment key={name}>{parts[name]}</Fragment>)}</div>)}</main>
    {hint && <div className="hint" role="status">{hint}</div>}
    <dialog ref={dialog} aria-labelledby="sheet-title" onClose={() => setSheet(undefined)} {...{ closedby: "any" }}>
      {sheet?.stage === "done" ? <div className="done">
        <div className="tick" aria-hidden><svg viewBox="0 0 40 40"><path d="M10 21l7 7 14-16" /></svg></div>
        <h2 id="sheet-title">{sheet.act.done}</h2>
        <a href={chain.blockExplorers.default.url + "/tx/" + sheet.hash} target="_blank" rel="noreferrer">View receipt</a>
        <button type="button" className="first" autoFocus onClick={() => dialog.current?.close()}>Done</button>
      </div> : sheet && <form onSubmit={(event) => {
        event.preventDefault();
        void send(sheet.act, new Form(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>));
      }}>
        <h2 id="sheet-title">{sheet.act.label}</h2>
        {sheet.act.say && <p>{sheet.act.say}</p>}
        {sheet.act.fields?.map((f) => <label key={f.key}><span>{f.label}</span>
          {f.kind === "pick" ? <select name={f.key} defaultValue={f.start}>{f.options?.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            : f.kind === "long" ? <textarea name={f.key} defaultValue={f.start} placeholder={f.hint} rows={4} maxLength={280} />
            : <input name={f.key} defaultValue={f.start} placeholder={f.hint} autoComplete="off" maxLength={96}
                inputMode={f.kind === "gd" ? "decimal" : f.kind === "number" ? "numeric" : "text"} />}</label>)}
        {typeof sheet.act.spend === "bigint" && sheet.act.spend > 0n && <p className="cost"><span>From your wallet</span><b>{gd(sheet.act.spend)}</b></p>}
        {sheet.error && <p className="bad" role="alert">{sheet.error}</p>}
        <button type="submit" className="first" disabled={sheet.stage === "wait"}>{sheet.stage === "wait" ? sheet.note : "Confirm in wallet"}</button>
        <button type="button" className="second" onClick={() => dialog.current?.close()}>{sheet.stage === "wait" ? "Hide" : "Go back"}</button>
      </form>}
    </dialog>
  </div>;
}
