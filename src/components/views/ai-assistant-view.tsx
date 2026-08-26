"use client";

import * as React from "react";
import { Bot, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/shared/ui-kit";
import { Button } from "@/components/ui/button";
import { ChatPanel } from "@/components/shared/chat-panel";

export default function AiAssistantView() {
  const [panelKey, setPanelKey] = React.useState(0);
  return (
    <div className="flex flex-col h-[calc(100vh-7.2rem)] min-h-[520px] fade-up">
      <PageHeader
        title="AI Drilling Assistant"
        description="Evidence-backed Q&A over the indexed well corpus. Answers distinguish historical facts from AI inference and predictions — always reviewed through cited sources."
        breadcrumbs={[{ label: "Home", href: "#/app/dashboard" }, { label: "AI Drilling Assistant" }]}
        actions={
          <Button variant="outline" size="sm" onClick={() => setPanelKey((k) => k + 1)}>
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> New conversation
          </Button>
        }
      />
      <div className="flex-1 min-h-0 glass-panel rounded-xl overflow-hidden flex flex-col">
        <ChatPanel key={panelKey} />
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground flex items-center gap-1.5">
        <Bot className="h-3 w-3" /> Local deterministic engine — no external AI provider required. Advisory-only: the assistant never issues equipment commands.
      </p>
    </div>
  );
}

export { ChatPanel };
