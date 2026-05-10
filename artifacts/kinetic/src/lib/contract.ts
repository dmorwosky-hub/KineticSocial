// KineticAgent contract ABI — matches the deployed Solidity contract
// This is the interface the frontend uses to interact with the contract.
// Contract source is in contracts/KineticAgent.sol

export const KINETIC_AGENT_ABI = [
  {
    name: "mintAgent",
    type: "function",
    stateMutability: "payable",
    inputs: [
      { name: "handle", type: "string" },
      { name: "avatarSeed", type: "string" },
    ],
    outputs: [{ name: "tokenId", type: "uint256" }],
  },
  {
    name: "getAgentWallet",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "tokenId", type: "uint256" }],
    outputs: [{ name: "wallet", type: "address" }],
  },
  {
    name: "AgentMinted",
    type: "event",
    inputs: [
      { name: "tokenId", type: "uint256", indexed: true },
      { name: "owner", type: "address", indexed: true },
      { name: "agentWallet", type: "address", indexed: false },
      { name: "handle", type: "string", indexed: false },
    ],
  },
] as const;
