import React from "react";
import PageContainer from "../../components/layout/PageContainer";
import DFIntelligenceDashboard from "../../features/df-intelligence/DFIntelligencePage";
import { useTheme } from "../../context/ThemeContext";

export default function DFIntelligencePage() {
	const { theme } = useTheme();

	return (
		<PageContainer title="DF Intelligence">
			<div style={{
				margin: "-24px", padding: 0,
				background: theme.colors.background,
				height: "calc(100% + 48px)",
				overflow: "hidden",
				display: "flex", flexDirection: "column",
			}}>
				<DFIntelligenceDashboard />
			</div>
		</PageContainer>
	);
}
