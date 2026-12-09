"use client";

import { HeadToHeadPanel } from "@/components/head-to-head-panel";
import { LayoutWrapper } from "@/components/layout-wrapper";
import { ViewHeader } from "@/components/view-header";

export default function HeadToHeadPage() {
  return (
    <LayoutWrapper>
      <div className="flex flex-col gap-6">
        <ViewHeader
          title="Head-to-Head"
          subtitle="PatchCourt adjudication vs raw SonarQube reporting on the same labeled findings"
        />
        <HeadToHeadPanel />
      </div>
    </LayoutWrapper>
  );
}
