import type { AssistantMessage } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, type TUI } from "@earendil-works/pi-tui";

const formatPathFromHome = (cwd: string): string => {
	const home = process.env.HOME;
	if (!home) return cwd;
	if (cwd === home) return "~";
	return cwd.startsWith(`${home}/`) ? `~${cwd.slice(home.length)}` : cwd;
};

export default function (pi: ExtensionAPI) {
	let diffCounts = { modified: 0, staged: 0, untracked: 0 };
	let tuiRef: TUI | null = null;
	let currentModel: { provider: string; id: string } | null = null;

	pi.on("model_select", async (event) => {
		currentModel = { provider: event.model.provider, id: event.model.id };
		tuiRef?.requestRender();
	});

	const refreshDiff = async () => {
		try {
			const result = await pi.exec("git", ["status", "--porcelain"]);
			if (result.code !== 0) return;

			let modified = 0, staged = 0, untracked = 0;
			for (const line of result.stdout.split("\n")) {
				if (!line || line.length < 2) continue;
				const x = line[0]; // staging area
				const y = line[1]; // working tree
				if (x === "?" && y === "?") {
					untracked++;
				} else {
					if (y === "M" || y === "D") modified++;
					if (x === "M" || x === "A" || x === "D" || x === "R" || x === "C") staged++;
				}
			}
			diffCounts = { modified, staged, untracked };
			tuiRef?.requestRender();
		} catch {
			// not a git repo or git not available
		}
	};

	const installFooter = async (_event: unknown, ctx: Parameters<Parameters<typeof pi.on<"session_start">>[1]>[1]) => {
		if (!ctx.hasUI) return;
		if (ctx.model) {
			currentModel = { provider: ctx.model.provider, id: ctx.model.id };
		}
		await refreshDiff();

		ctx.ui.setFooter((tui, theme, footerData) => {
			tuiRef = tui;
			const unsub = footerData.onBranchChange(() => {
				refreshDiff();
				tui.requestRender();
			});

			return {
				dispose: () => { unsub(); tuiRef = null; },
				invalidate() {},
				render(width: number): string[] {
					const folder = formatPathFromHome(process.cwd());

					const branch = footerData.getGitBranch();
					let branchSeg = branch || "no-repo";
					const parts: string[] = [];
					if (diffCounts.modified) parts.push(`*${diffCounts.modified}`);
					if (diffCounts.staged) parts.push(`+${diffCounts.staged}`);
					if (diffCounts.untracked) parts.push(`?${diffCounts.untracked}`);
					if (parts.length) branchSeg += " " + parts.join(" ");

					let totalInput = 0, totalOutput = 0, totalCost = 0;
					for (const e of ctx.sessionManager.getBranch()) {
						if (e.type === "message" && e.message.role === "assistant") {
							const m = e.message as AssistantMessage;
							totalInput += m.usage.input;
							totalOutput += m.usage.output;
							totalCost += m.usage.cost.total;
						}
					}
					const fmt = (n: number) =>
						n < 1000 ? `${n}`
						: n < 10000 ? `${(n / 1000).toFixed(1)}k`
						: n < 1_000_000 ? `${Math.round(n / 1000)}k`
						: n < 10_000_000 ? `${(n / 1_000_000).toFixed(1)}M`
						: `${Math.round(n / 1_000_000)}M`;

					const contextUsage = ctx.getContextUsage();
					const ctxWindow = contextUsage?.contextWindow ?? 0;
					const ctxPct = contextUsage?.percent;
					const ctxStr = ctxPct !== null && ctxPct !== undefined
						? `${ctxPct.toFixed(1)}%/${fmt(ctxWindow)}`
						: `?/${fmt(ctxWindow)}`;

					let contextColored: string;
					if (ctxPct && ctxPct > 90) contextColored = theme.fg("error", ctxStr);
					else if (ctxPct && ctxPct > 70) contextColored = theme.fg("warning", ctxStr);
					else contextColored = ctxStr;

					const sep = theme.fg("dim", " | ");
					const folderPart = theme.fg("accent", folder);
					const branchPart = theme.fg("success", branchSeg);

					const tokenPart = theme.fg("dim", `↑${fmt(totalInput)} ↓${fmt(totalOutput)} $${totalCost.toFixed(3)}`);
					const modelPart = currentModel
						? theme.fg("dim", `(${currentModel.provider}) ${currentModel.id}`)
						: theme.fg("dim", "no-model");
					const line = folderPart + sep + branchPart + sep + contextColored + sep + tokenPart + sep + modelPart;

					return [truncateToWidth(line, width)];
				},
			};
		});
	};

	pi.on("session_start", installFooter as any);
	pi.on("session_switch", installFooter as any);
	pi.on("turn_end", async () => { await refreshDiff(); });
}
