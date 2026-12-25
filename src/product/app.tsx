import type { Address } from "viem";
import { IdCard } from "lucide-react";
import { VerandaCrew33afAbi, VerandaCrew33afAddress } from "../contracts";
import { chain, publicClient } from "../lib/chain";
import { G, P, T, day, gd, left, many, same, who, type Act, type Ctx, type Product, type View } from "../studio/kit";
import { Pass } from "../studio/scenes";

const address = VerandaCrew33afAddress[chain.id];
const load = (user: Address, at: bigint) => publicClient.readContract({ address: address!, abi: VerandaCrew33afAbi, functionName: "look", args: [user, at], authorizationList: undefined });
type Data = Awaited<ReturnType<typeof load>>;
const sample: Data = { time: T, pages: 1n, price: G(800), season: 2592000n, members: 27n, visits: 214n, takings: G(5600), myPass: 27n, guestOf: 0n, tappedToday: false, mine: { id: 27n, owner: P(1), until: T + 1600000n, visits: 9n, guests: [P(2)], asking: [P(5)] }, host: { id: 0n, owner: P(0), until: 0n, visits: 0n, guests: [], asking: [] }, passes: [
  { id: 27n, owner: P(1), until: T + 1600000n, visits: 9n, guests: [P(2)], asking: [P(5)] }, { id: 26n, owner: P(3), until: T + 900000n, visits: 14n, guests: [P(4), P(6)], asking: [] }] };

function view({ d, me, boss, now, back }: Ctx<Data>): View {
  const mine = d.myPass ? d.mine : undefined, good = mine && now < Number(mine.until), guest = !mine && d.guestOf > 0n ? d.host : undefined;
  const invited = guest?.guests.some((g) => same(g, me)), isGuest = invited && now < Number(guest!.until);
  const open: Act = { label: d.price ? "Change the season" : "Open the season", done: "The season is open", method: "openSeason", fields: [{ key: "price", label: "Pass price (G$)", kind: "gd", hint: "800" }, { key: "days", label: "A season lasts", kind: "pick", start: "30", options: [["7", "1 week"], ["30", "1 month"], ["90", "3 months"]] }], args: (f) => [f.gd("price"), f.int("days")] };
  const buy: Act = { label: mine ? "Renew for " + gd(d.price) : "Get my pass", done: mine ? "Season added" : "You’re on the list", method: "getPass", args: () => [d.price], spend: d.price };
  const tap: Act = { label: "Tap in for today", done: "Tapped in", method: "tapIn" };
  return {
    scene: <Pass title={mine ? "Member" : isGuest ? "Guest" : "Veranda Crew"} line={mine ? (good ? "Good until " + day(mine.until) : "Season ended") : isGuest ? "In with pass " + d.guestOf : d.price ? "Yours for " + gd(d.price) : "Doors open soon"} serial={"No. " + String(mine?.id ?? d.members + 1n).padStart(3, "0")} seed={Number(mine?.id ?? 7n)} tag={good || isGuest ? "In" : undefined}
      rows={[["Visits", String(mine?.visits ?? 0)], ["Guests", (mine?.guests.length ?? 0) + " of 2"]]} />,
    stats: [["Members", String(d.members)], ["Visits", String(d.visits)], ["Pass", d.price ? gd(d.price) : "Not set"]],
    title: !d.price ? (boss ? "Open the season" : "Doors open soon") : mine ? (good ? "You’re in" : "Your season ended") : isGuest ? "You’re a guest" : invited ? "Your host’s season ended" : guest ? "Waiting for a yes" : "Join the crew",
    text: !d.price ? "Set a price and how long a season lasts." : mine ? (good ? left(mine.until, now) + " left this season." : "Renew to get back on the list.") : isGuest ? "You’re in for as long as your host is." : invited ? "Get your own pass, or wait for your host to renew." : guest ? "The pass owner can say yes from their own phone." : "Get your own pass, or ask a member below to bring you.",
    acts: [boss && !d.price && open, (good || isGuest) && !d.tappedToday && tap, d.price > 0n && !isGuest && buy, boss && d.takings > 0n && { label: "Collect " + gd(d.takings), done: "Takings collected", method: "collect" }, boss && d.price > 0n && open],
    list: { title: "The list", empty: "No members yet. Yours could be number one.", cards: [
      ...(back ? [] : mine?.asking ?? []).map((friend) => ({ id: "ask" + friend, title: who(friend, me) + " wants to come with you", tag: "Asking", tone: "warn" as const, acts: [{ label: "Yes, my guest", done: "Guest added", method: "answerGuest", args: () => [friend, true] }, { label: "No", done: "Answered", method: "answerGuest", args: () => [friend, false] }] })),
      ...d.passes.map((p) => ({ id: String(p.id), title: "No. " + p.id + " · " + who(p.owner, me), tag: now < Number(p.until) ? "In" : "Ended", tone: now < Number(p.until) ? "good" as const : undefined, note: many(p.visits, "visit") + " · " + many(p.guests.length, "guest"),
        acts: [!mine && !d.guestOf && p.guests.length < 2 && { label: "Ask to be a guest", done: "Asked. Now tell them", method: "askToBeGuest", args: () => [p.id] }] }))] },
  };
}

export const product: Product<Data> = { address, abi: VerandaCrew33afAbi, icon: IdCard, load, sample, view,
  layout: [["lanyard",["scene"]],["rope",["next","extra","stats"]],["door",["words","list","how"]]],
  how: [
  "The crew sets the price and how many days a season lasts.",
  "A pass is an NFT in your wallet. Renew it to add another season.",
  "Two friends can ask to be your guests. You say yes, and they’re in for as long as you are.",
  "Members tap in once a day, so the crew can see who really shows up.",
  "You can sell or give your pass away. Your guests stay with the pass."
] };
