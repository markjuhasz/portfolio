import fs from "node:fs";
import path from "node:path";

const root = path.join(process.cwd(), "apps", "web", "src");

const pairs = [
  [/from-slate-950\b/g, "from-background"],
  [/to-slate-950\b/g, "to-background"],
  [/from-slate-900\b/g, "from-card"],
  [/to-slate-900\b/g, "to-card"],
  [/from-slate-800\b/g, "from-muted"],
  [/to-slate-800\b/g, "to-muted"],
  [/bg-slate-950\/60\b/g, "bg-background/60"],
  [/bg-slate-950\/40\b/g, "bg-background/40"],
  [/bg-slate-950\/20\b/g, "bg-background/20"],
  [/bg-slate-950\b/g, "bg-background"],
  [/bg-slate-900\/95\b/g, "bg-card/95"],
  [/bg-slate-900\/90\b/g, "bg-card/90"],
  [/bg-slate-900\/80\b/g, "bg-card/80"],
  [/bg-slate-900\/60\b/g, "bg-card/60"],
  [/bg-slate-900\/40\b/g, "bg-card/40"],
  [/bg-slate-900\b/g, "bg-card"],
  [/bg-slate-800\/80\b/g, "bg-muted/90"],
  [/bg-slate-800\/50\b/g, "bg-muted/80"],
  [/bg-slate-800\b/g, "bg-muted"],
  [/hover:bg-slate-800\/50\b/g, "hover:bg-muted/80"],
  [/hover:bg-slate-800\b/g, "hover:bg-muted"],
  [/hover:bg-slate-900\b/g, "hover:bg-card"],
  [/border-slate-900\/60\b/g, "border-border/35"],
  [/border-slate-800\/80\b/g, "border-border/30"],
  [/border-slate-800\b/g, "border-border/40"],
  [/border-slate-700\b/g, "border-border/50"],
  [/border-slate-600\b/g, "border-border/55"],
  [/border-slate-500\b/g, "border-border/60"],
  [/border-slate-400\b/g, "border-border/65"],
  [/ring-slate-700\b/g, "ring-border/50"],
  [/divide-slate-800\b/g, "divide-border/25"],
  [/text-slate-50\b/g, "text-foreground"],
  [/text-slate-100\b/g, "text-foreground"],
  [/text-slate-200\b/g, "text-foreground"],
  [/text-slate-300\b/g, "text-foreground/90"],
  [/text-slate-400\b/g, "text-muted-foreground"],
  [/text-slate-500\b/g, "text-muted-foreground"],
  [/text-slate-600\b/g, "text-muted-foreground"],
  [/text-emerald-300\b/g, "text-tertiary"],
  [/text-emerald-200\/90\b/g, "text-tertiary/90"],
  [/text-emerald-200\b/g, "text-tertiary"],
  [/bg-emerald-950\/20\b/g, "bg-tertiary/10"],
  [/border-emerald-900\/60\b/g, "border-tertiary/25"],
  [/text-amber-300\b/g, "text-amber-600 dark:text-amber-400"],
  [/text-amber-200\/90\b/g, "text-amber-700/90 dark:text-amber-300/90"],
  [/border-amber-900\/60\b/g, "border-amber-500/35 dark:border-amber-700/50"],
  [/bg-amber-950\/20\b/g, "bg-amber-500/10 dark:bg-amber-950/25"],
  [/bg-zinc-950\b/g, "bg-background"],
  [/bg-zinc-900\b/g, "bg-card"],
  [/text-zinc-100\b/g, "text-foreground"],
  [/text-zinc-400\b/g, "text-muted-foreground"],
  [/border-zinc-800\b/g, "border-border/40"],
  [/bg-slate-700\b/g, "bg-muted"],
  [/border-slate-300\b/g, "border-border"],
  [/text-slate-700\b/g, "text-foreground"],
  [/bg-slate-100\b/g, "bg-muted"],
  [/text-slate-800\b/g, "text-foreground"],
  [/bg-slate-200\b/g, "bg-muted"],
  [/ring-slate-500\b/g, "ring-border/50"],
  [/text-slate-900\b/g, "text-foreground"],
  [/text-slate-950\b/g, "text-white"],
  [/hover:bg-white\b/g, "hover:bg-card"],
  [/ring-offset-slate-950\b/g, "ring-offset-background"],
  [/!bg-slate-400\b/g, "!bg-muted-foreground"],
  [/border-slate-900\b/g, "border-border/30"],
  [/hover:bg-slate-600\b/g, "hover:bg-muted"],
  [/hover:bg-slate-700\b/g, "hover:bg-muted"]
];

function walk(dir, files = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      if (name !== "node_modules" && name !== ".next") walk(p, files);
    } else if (/\.(tsx|ts|jsx|js|css)$/.test(name)) {
      files.push(p);
    }
  }
  return files;
}

let changed = 0;
for (const file of walk(root)) {
  let c = fs.readFileSync(file, "utf8");
  const orig = c;
  for (const [re, to] of pairs) {
    c = c.replace(re, to);
  }
  if (c !== orig) {
    fs.writeFileSync(file, c);
    changed++;
  }
}

console.log(`Updated ${changed} files.`);
