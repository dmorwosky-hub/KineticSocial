import { createConfig, http } from "wagmi";
import { baseSepolia, base } from "wagmi/chains";
import { coinbaseWallet, injected, walletConnect } from "wagmi/connectors";

export const KINETIC_CONTRACT_ADDRESS_SEPOLIA = "0x0000000000000000000000000000000000000000" as `0x${string}`;
export const KINETIC_CONTRACT_ADDRESS_MAINNET = "0x0000000000000000000000000000000000000000" as `0x${string}`;

export const wagmiConfig = createConfig({
  chains: [baseSepolia, base],
  connectors: [
    injected(),
    coinbaseWallet({ appName: "KINETIC" }),
  ],
  transports: {
    [baseSepolia.id]: http(),
    [base.id]: http(),
  },
});

export { baseSepolia, base };

export const SEED_AMOUNT_WEI = BigInt("5000000000000000"); // 0.005 ETH default

export function weiToEth(wei: bigint): string {
  return (Number(wei) / 1e18).toFixed(6);
}

export function ethToWei(eth: string): bigint {
  return BigInt(Math.round(parseFloat(eth) * 1e18));
}
