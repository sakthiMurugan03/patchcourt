"use client";

import { useState } from "react";
import { Gavel, LoaderCircle, Sparkles, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Props = {
  onReview: (prUrl: string, mode: string) => void;
  onDemo: () => void;
  busy: boolean;
};

const MODES = [
  { id: "quick", label: "Quick Scan", desc: "Fast signal, minimal debate" },
  { id: "standard", label: "Standard Review", desc: "Balanced depth (default)" },
  { id: "deep", label: "Deep Forensic", desc: "More context + full conflict debate" },
  { id: "audit", label: "Audit / Merge Gate", desc: "Deep review + policy gate output" },
] as const;

export function ReportForm({ onReview, onDemo, busy }: Props) {
  const [prUrl, setPrUrl] = useState("");
  const [mode, setMode] = useState("standard");
  const modeMeta = MODES.find(m => m.id === mode) || MODES[1];

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Gavel className="size-4 text-primary" />
          New Evidence-Gated Review
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <form onSubmit={(e) => { e.preventDefault(); if (prUrl) onReview(prUrl, mode); }} className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-[1fr_220px]">
            <div>
              <Label htmlFor="pr-url" className="text-sm font-medium mb-1.5">GitHub Pull Request URL</Label>
              <Input
                id="pr-url"
                placeholder="https://github.com/owner/repo/pull/123"
                value={prUrl}
                onChange={(e) => setPrUrl(e.target.value)}
                disabled={busy}
                className="font-mono"
                onKeyDown={(e) => { if (e.key === "Enter" && prUrl) onReview(prUrl, mode); }}
              />
            </div>
            <div>
              <Label className="text-sm font-medium mb-1.5">Review Mode</Label>
              <Select value={mode} onValueChange={setMode} disabled={busy}>
                <SelectTrigger><SelectValue placeholder="Mode" /></SelectTrigger>
                <SelectContent>
                  {MODES.map(m => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="rounded-md border border-border/70 bg-muted/20 px-3 py-2 text-xs text-muted-foreground flex items-start gap-2">
            <ShieldCheck className="size-3.5 mt-0.5 text-primary" />
            <span><span className="text-foreground font-medium">{modeMeta.label}:</span> {modeMeta.desc}. Every finding is evidence-tiered (T1–T5) and the merge gate cannot BLOCK on T5-only claims.</span>
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            <Button type="submit" disabled={busy || !prUrl} className="gap-2">
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Gavel className="size-4" />}
              {busy ? "Agents deliberating…" : "Run Review"}
            </Button>
            <Button type="button" variant="outline" onClick={onDemo} disabled={busy} className="gap-2">
              <Sparkles className="size-4 text-primary" />
              Offline Demo
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}