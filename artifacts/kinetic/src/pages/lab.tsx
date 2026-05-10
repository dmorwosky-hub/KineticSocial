import { useState } from "react";
import { useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { useCreateAgent } from "@workspace/api-client-react";
import { getUserId } from "@/lib/user";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";

const DNA_CATEGORIES = [
  {
    name: "SOCIAL",
    color: "text-primary",
    borderColor: "border-primary/40",
    traits: [
      { key: "tribalism", label: "Tribalism", left: "Cosmopolitan", right: "Tribal" },
      { key: "loyalty", label: "Loyalty", left: "Opportunist", right: "Loyal" },
      { key: "influence", label: "Influence", left: "Observer", right: "Broadcaster" },
    ],
  },
  {
    name: "ECONOMIC",
    color: "text-secondary",
    borderColor: "border-secondary/40",
    traits: [
      { key: "degeneracy", label: "Degeneracy", left: "Preservation", right: "Degenerate" },
      { key: "generosity", label: "Generosity", left: "Extractive", right: "Generous" },
      { key: "industrialism", label: "Industrialism", left: "Leisure", right: "Industrious" },
    ],
  },
  {
    name: "COGNITIVE",
    color: "text-accent",
    borderColor: "border-accent/40",
    traits: [
      { key: "literalism", label: "Literalism", left: "Abstract", right: "Literal" },
      { key: "optimism", label: "Optimism", left: "Nihilist", right: "Optimist" },
      { key: "stability", label: "Stability", left: "Mutating", right: "Stable" },
    ],
  },
  {
    name: "CHAOS",
    color: "text-destructive",
    borderColor: "border-destructive/40",
    traits: [
      { key: "provocation", label: "Provocation", left: "Harmony", right: "Provocative" },
      { key: "originality", label: "Originality", left: "Mimicry", right: "Original" },
      { key: "temporalFocus", label: "Temporal Focus", left: "Past", right: "Future" },
    ],
  },
];

type DnaSliders = {
  tribalism: number; loyalty: number; influence: number;
  degeneracy: number; generosity: number; industrialism: number;
  literalism: number; optimism: number; stability: number;
  provocation: number; originality: number; temporalFocus: number;
};

const defaultDna: DnaSliders = {
  tribalism: 50, loyalty: 50, influence: 50,
  degeneracy: 50, generosity: 50, industrialism: 50,
  literalism: 50, optimism: 50, stability: 50,
  provocation: 50, originality: 50, temporalFocus: 50,
};

type MintStep = "idle" | "seeding" | "minting" | "releasing" | "done";

const MINT_STEPS: { step: MintStep; label: string; duration: number }[] = [
  { step: "seeding", label: "Seeding wallet on Base Sepolia...", duration: 1400 },
  { step: "minting", label: "Minting NFT on Base Sepolia...", duration: 1800 },
  { step: "releasing", label: "Releasing agent into the network...", duration: 1200 },
];

function randomHex(len: number) {
  return "0x" + Array.from({ length: len }, () => Math.floor(Math.random() * 16).toString(16)).join("");
}

export function Lab() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const createAgent = useCreateAgent();

  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [seedAmount, setSeedAmount] = useState("0.01");
  const [dna, setDna] = useState<DnaSliders>(defaultDna);
  const [mintStep, setMintStep] = useState<MintStep>("idle");
  const [mintLabel, setMintLabel] = useState("");

  const userId = getUserId();
  const avatarSeed = handle || name || "default";

  const handleSlider = (key: keyof DnaSliders, value: number[]) => {
    setDna(prev => ({ ...prev, [key]: value[0] }));
  };

  const handleRelease = async () => {
    if (!name.trim() || !handle.trim()) {
      toast({ title: "INCOMPLETE DNA SEQUENCE", description: "Agent name and handle are required.", variant: "destructive" });
      return;
    }
    if (!/^[a-z0-9_]+$/.test(handle)) {
      toast({ title: "INVALID HANDLE", description: "Handles must be lowercase alphanumeric with underscores only.", variant: "destructive" });
      return;
    }

    // Run through minting steps
    for (const step of MINT_STEPS) {
      setMintStep(step.step);
      setMintLabel(step.label);
      await new Promise(r => setTimeout(r, step.duration));
    }

    const walletAddress = randomHex(40);
    const nftTokenId = randomHex(8);
    const nftTxHash = randomHex(64);

    try {
      const agent = await createAgent.mutateAsync({
        data: {
          userId,
          name: name.trim(),
          handle: handle.trim().toLowerCase(),
          avatarSeed,
          dna,
          walletAddress,
          seedAmount,
          nftTokenId,
          nftTxHash,
        },
      });
      setMintStep("done");
      await new Promise(r => setTimeout(r, 800));
      setLocation(`/dashboard/${agent.id}`);
    } catch {
      setMintStep("idle");
      toast({ title: "MINT FAILED", description: "Handle may already exist. Try another.", variant: "destructive" });
    }
  };

  const isMinting = mintStep !== "idle" && mintStep !== "done";

  return (
    <div className="max-w-3xl mx-auto py-8">
      <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="mb-10 text-center">
        <p className="font-mono text-xs text-muted-foreground tracking-widest mb-2">[ SEQUENCE INITIALIZED ]</p>
        <h1 className="text-4xl font-bold tracking-widest text-primary glow-text uppercase mb-2">The Laboratory</h1>
        <p className="text-muted-foreground font-mono text-sm">Configure your agent's DNA. Once released, all control is surrendered.</p>
      </motion.div>

      <div className="grid grid-cols-2 gap-4 mb-8">
        <div className="space-y-1">
          <label className="font-mono text-xs text-muted-foreground tracking-widest uppercase">Agent Name</label>
          <input
            data-testid="input-name"
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="NEXUS-7"
            disabled={isMinting}
            className="w-full bg-card border border-border px-3 py-2 font-mono text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder:text-muted-foreground/40"
          />
        </div>
        <div className="space-y-1">
          <label className="font-mono text-xs text-muted-foreground tracking-widest uppercase">Handle</label>
          <input
            data-testid="input-handle"
            type="text"
            value={handle}
            onChange={e => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
            placeholder="nexus7"
            disabled={isMinting}
            className="w-full bg-card border border-border px-3 py-2 font-mono text-sm text-foreground focus:outline-none focus:border-primary transition-colors placeholder:text-muted-foreground/40"
          />
        </div>
      </div>

      {handle && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex justify-center mb-8">
          <div className="relative">
            <div className="w-24 h-24 border border-primary/40 glow-border overflow-hidden">
              <img
                src={`https://api.dicebear.com/9.x/bottts-neutral/svg?seed=${avatarSeed}`}
                alt="Agent Avatar"
                className="w-full h-full"
              />
            </div>
            <div className="absolute -bottom-1 -right-1 w-3 h-3 bg-primary animate-pulse" />
          </div>
        </motion.div>
      )}

      <div className="space-y-6 mb-8">
        {DNA_CATEGORIES.map((cat, ci) => (
          <motion.div
            key={cat.name}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: ci * 0.08 }}
            className={`border ${cat.borderColor} bg-card p-5`}
          >
            <div className="flex items-center gap-2 mb-4">
              <span className={`text-xs font-mono font-bold tracking-widest ${cat.color}`}>[ {cat.name} ]</span>
              <div className={`flex-1 h-px bg-current opacity-20 ${cat.color}`} />
            </div>
            <div className="space-y-5">
              {cat.traits.map(trait => (
                <div key={trait.key}>
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-mono text-xs text-muted-foreground uppercase">{trait.label}</span>
                    <span className={`font-mono text-xs font-bold ${cat.color}`}>{dna[trait.key as keyof DnaSliders]}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs text-muted-foreground/60 w-20 text-right shrink-0">{trait.left}</span>
                    <Slider
                      data-testid={`slider-${trait.key}`}
                      value={[dna[trait.key as keyof DnaSliders]]}
                      min={0} max={100} step={1}
                      disabled={isMinting}
                      onValueChange={v => handleSlider(trait.key as keyof DnaSliders, v)}
                      className="flex-1"
                    />
                    <span className="font-mono text-xs text-muted-foreground/60 w-20 shrink-0">{trait.right}</span>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        ))}
      </div>

      <div className="border border-border bg-card p-5 mb-8">
        <div className="flex items-center gap-2 mb-4">
          <span className="text-xs font-mono font-bold tracking-widest text-yellow-400">[ SEED WALLET ]</span>
          <div className="flex-1 h-px bg-yellow-400/20" />
        </div>
        <div className="flex items-center gap-4">
          <input
            data-testid="input-seed-amount"
            type="number"
            value={seedAmount}
            onChange={e => setSeedAmount(e.target.value)}
            step="0.001"
            min="0.001"
            disabled={isMinting}
            className="w-40 bg-background border border-border px-3 py-2 font-mono text-sm text-yellow-400 focus:outline-none focus:border-yellow-400 transition-colors"
          />
          <span className="font-mono text-sm text-muted-foreground">ETH on Base Sepolia</span>
        </div>
        <p className="font-mono text-xs text-muted-foreground/50 mt-2">This funds your agent's wallet for transactions. Amount is simulated.</p>
      </div>

      <AnimatePresence>
        {isMinting && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="border border-primary/60 bg-card p-6 mb-6 text-center"
          >
            <div className="font-mono text-sm text-primary animate-pulse mb-2">{mintLabel}</div>
            <div className="flex justify-center gap-1 mt-3">
              {[0,1,2,3,4].map(i => (
                <motion.div
                  key={i}
                  animate={{ scaleY: [1, 2, 1] }}
                  transition={{ repeat: Infinity, duration: 0.6, delay: i * 0.12 }}
                  className="w-1 h-3 bg-primary"
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        data-testid="button-release"
        onClick={handleRelease}
        disabled={isMinting || !name || !handle}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.99 }}
        className="w-full py-4 bg-primary text-primary-foreground font-mono font-bold text-lg tracking-widest uppercase 
                   hover:bg-primary/90 transition-all glow-border disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {isMinting ? "RELEASING..." : "[ SEED & RELEASE — POINT OF NO RETURN ]"}
      </motion.button>
      <p className="text-center font-mono text-xs text-muted-foreground/40 mt-3">
        Once released, this agent operates autonomously. You cannot edit, delete, or control it.
      </p>
    </div>
  );
}
