import React from "react";
import PageContainer from "../../../components/layout/PageContainer";
import { IntelliSearchChat } from "../components/IntelliSearchChat";

export default function IntelliSearchPage() {
  return (
    <PageContainer title="INTELL-I SEARCH">
      <div style={{ height: "calc(100vh - 140px)", display: "flex", flexDirection: "column" }}>
        <IntelliSearchChat />
      </div>
    </PageContainer>
  );
}
