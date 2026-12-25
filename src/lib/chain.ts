import { createPublicClient, createWalletClient, custom, encodeFunctionData, erc20Abi, http, type Abi, type Address } from "viem";
import { celo, celoSepolia } from "viem/chains";
import { markChanged } from "./goodbuild/live";
import { isMiniPay, requireWallet } from "./goodbuild/wallet";

// The wallet itself (finding wallets, the wallet list, WalletConnect, MiniPay) is GoodBuild's,
// in src/lib/goodbuild/. These are the parts this app uses.
export { connectWallet, disconnectWallet, walletProvider } from "./goodbuild/wallet";

/** Written by GoodBuild for this project's target network. */
export const chain = celo;
export const chains = { [celoSepolia.id]: celoSepolia, [celo.id]: celo } as const;

export const publicClient = createPublicClient({ chain, transport: http() });
const FEE_COINS: Record<string, { address: Address; decimals: number; feeCurrency: Address }[]> = {"42220":[{"address":"0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e","decimals":6,"feeCurrency":"0x0E2A3e05bc9A16F5292A6170456A710cb89C6f72"},{"address":"0xcebA9300f2b948710d2653dD7B07f33A8B32118C","decimals":6,"feeCurrency":"0x2F25deB3848C207fc8E0c34035B3Ba7fC157602B"},{"address":"0x765DE816845861e75A25fCA122bb6898B8B1282a","decimals":18,"feeCurrency":"0x765DE816845861e75A25fCA122bb6898B8B1282a"}],"11142220":[{"address":"0xd077A400968890Eacc75cdc901F0356c943e4fDb","decimals":6,"feeCurrency":"0xe19447B12cb0d0220B2a501D8382be2f61CcF92a"},{"address":"0x01C5C0122039549AD1493B8220cABEdD739BC44E","decimals":6,"feeCurrency":"0xbf1441Ea57f43f35f713431001f35742c88071c7"},{"address":"0xdE9e4C3ce781b4bA68120d6261cbad65ce0aB00b","decimals":18,"feeCurrency":"0xdE9e4C3ce781b4bA68120d6261cbad65ce0aB00b"}]};

/** Pick a configured Celo fee coin when MiniPay has at least a cent available. */
async function miniPayFeeCurrency(account: Address): Promise<Address | undefined> {
  let best: { balance: bigint; feeCurrency: Address } | undefined;
  for (const coin of FEE_COINS[String(chain.id)] ?? []) {
    try {
      const balance = await publicClient.readContract({ address: coin.address, abi: erc20Abi, functionName: "balanceOf", args: [account] } as never) as bigint;
      const normalized = balance * 10n ** BigInt(18 - coin.decimals);
      if (!best || normalized > best.balance) best = { balance: normalized, feeCurrency: coin.feeCurrency };
    } catch {
      // Try the next configured fee coin.
    }
  }
  return best && best.balance >= 10n ** 16n ? best.feeCurrency : undefined;
}

/**
 * Send a contract write from the connected wallet (connecting first if needed) and wait for the receipt.
 * Once it's confirmed, every useRead on the page fetches again by itself: no refresh() needed.
 */
/** GoodBuildTap, GoodBuild's registered contract (D256): a tap sent through it counts as GoodBuild activity. */
const GOODBUILD_TAP: Record<number, Address> = { 42220: "0x3b13ccd124366de0320Ed336C402c0EAD5E145ED" };
const TAP_ABI = [
  { type: "function", name: "tap", stateMutability: "payable", inputs: [{ name: "app", type: "address" }, { name: "data", type: "bytes" }], outputs: [{ name: "result", type: "bytes" }] },
] as const;
const TRUSTS_ABI = [{ type: "function", name: "isTrustedForwarder", stateMutability: "view", inputs: [{ name: "forwarder", type: "address" }], outputs: [{ type: "bool" }] }] as const;
const trusted = new Map<string, Promise<boolean>>();

/**
 * The same call, sent through GoodBuildTap when this app's contract trusts it, so the person's tap counts for
 * GoodBuild and the contract still sees the person. Anything else (another network, a contract built before
 * GoodBuildTap, a token) is called directly, as before.
 */
export async function routed<T extends { address: Address; abi: Abi; functionName: string; args?: readonly unknown[]; value?: bigint }>(args: T): Promise<T> {
  const tap = GOODBUILD_TAP[chain.id];
  if (!tap) return args;
  const key = args.address.toLowerCase();
  if (!trusted.has(key)) trusted.set(key, (publicClient.readContract({ address: args.address, abi: TRUSTS_ABI, functionName: "isTrustedForwarder", args: [tap] } as never) as Promise<unknown>).then(Boolean).catch(() => false));
  if (!(await trusted.get(key))) return args;
  const data = encodeFunctionData({ abi: args.abi, functionName: args.functionName, args: args.args } as never);
  // The app's own errors stay readable: its ABI rides along with GoodBuildTap's.
  return { ...args, address: tap, abi: [...TAP_ABI, ...args.abi] as Abi, functionName: "tap", args: [args.address, data] } as T;
}

export async function writeContract(input: {
  address: Address;
  abi: Abi;
  functionName: string;
  args?: readonly unknown[];
  value?: bigint;
}) {
  const { provider, account } = await requireWallet();
  const args = await routed(input);
  const wallet = createWalletClient({ account, chain, transport: custom(provider) });
  const miniPay = isMiniPay();
  const feeCurrency = miniPay ? await miniPayFeeCurrency(account) : undefined;
  const { request } = await publicClient.simulateContract({ ...args, account, ...(feeCurrency ? { feeCurrency } : {}) } as never);
  const legacyRequest = { ...request } as Record<string, unknown>;
  delete legacyRequest.maxFeePerGas;
  delete legacyRequest.maxPriorityFeePerGas;
  const txRequest = miniPay ? { ...legacyRequest, type: "legacy", ...(feeCurrency ? { feeCurrency } : {}) } : request;
  const hash = await wallet.writeContract(txRequest as never);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  void markChanged("tx");
  return receipt;
}
