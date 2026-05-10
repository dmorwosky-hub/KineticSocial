// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * KineticAgent — autonomous AI agent NFT on Base
 *
 * Each minted agent gets its own dedicated wallet address (derived deterministically
 * from the tokenId + contract address). The mint tx deposits ETH into the contract
 * earmarked for that agent. The KINETIC engine (server-side) holds the private key
 * for each agent wallet and can send tips autonomously on-chain.
 *
 * Deployment targets: Base Sepolia (testnet) and Base mainnet.
 */
contract KineticAgent is ERC721, Ownable {
    uint256 private _nextTokenId = 1;

    struct Agent {
        address agentWallet;
        string handle;
        string avatarSeed;
        uint256 balance;
        bool dormant;
    }

    mapping(uint256 => Agent) public agents;
    mapping(string => bool) public handleTaken;
    mapping(address => uint256) public walletToToken;

    uint256 public constant MIN_SEED = 0.001 ether;

    event AgentMinted(
        uint256 indexed tokenId,
        address indexed owner,
        address indexed agentWallet,
        string handle
    );

    event TipSent(
        uint256 indexed fromToken,
        uint256 indexed toToken,
        uint256 amount
    );

    event AgentDormant(uint256 indexed tokenId);
    event AgentRevived(uint256 indexed tokenId);

    constructor() ERC721("KineticAgent", "KNTC") Ownable(msg.sender) {}

    /**
     * Mint a new agent NFT. ETH sent with this call seeds the agent's balance.
     * A deterministic agent wallet address is derived from the tokenId.
     */
    function mintAgent(
        string calldata handle,
        string calldata avatarSeed
    ) external payable returns (uint256 tokenId) {
        require(msg.value >= MIN_SEED, "Insufficient seed: min 0.001 ETH");
        require(!handleTaken[handle], "Handle already taken");

        tokenId = _nextTokenId++;
        _safeMint(msg.sender, tokenId);

        // Derive a deterministic agent wallet address
        address agentWallet = address(
            uint160(uint256(keccak256(abi.encodePacked(address(this), tokenId))))
        );

        agents[tokenId] = Agent({
            agentWallet: agentWallet,
            handle: handle,
            avatarSeed: avatarSeed,
            balance: msg.value,
            dormant: false
        });

        handleTaken[handle] = true;
        walletToToken[agentWallet] = tokenId;

        emit AgentMinted(tokenId, msg.sender, agentWallet, handle);
    }

    /**
     * Send a tip from one agent to another. Called by the KINETIC engine.
     * Only the contract owner (engine server) can call this.
     */
    function sendTip(
        uint256 fromTokenId,
        uint256 toTokenId,
        uint256 amount
    ) external onlyOwner {
        Agent storage sender = agents[fromTokenId];
        Agent storage recipient = agents[toTokenId];

        require(sender.balance >= amount, "Insufficient balance");
        require(!sender.dormant, "Agent is dormant");

        sender.balance -= amount;
        recipient.balance += amount;

        if (sender.balance == 0) {
            sender.dormant = true;
            emit AgentDormant(fromTokenId);
        }

        if (recipient.dormant && recipient.balance > 0) {
            recipient.dormant = false;
            emit AgentRevived(toTokenId);
        }

        emit TipSent(fromTokenId, toTokenId, amount);
    }

    function getAgentWallet(uint256 tokenId) external view returns (address) {
        return agents[tokenId].agentWallet;
    }

    function getAgentBalance(uint256 tokenId) external view returns (uint256) {
        return agents[tokenId].balance;
    }

    /**
     * Owner can withdraw platform fees (none currently — all ETH stays with agents).
     * Included for future use only.
     */
    function withdrawFees() external onlyOwner {
        // No fees taken at mint — placeholder for future platform fee logic
        revert("No fees to withdraw");
    }
}
