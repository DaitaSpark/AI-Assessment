"use client";

import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <Button variant="outline" size="lg" onClick={() => window.print()} className="print:hidden">
      Print / save as PDF
    </Button>
  );
}
