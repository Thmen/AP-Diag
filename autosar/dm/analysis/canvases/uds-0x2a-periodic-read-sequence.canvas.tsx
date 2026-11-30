import {
  Button,
  Callout,
  Card,
  CardBody,
  CardHeader,
  Grid,
  H1,
  H2,
  Pill,
  Row,
  Stack,
  Stat,
  Table,
  Text,
  useCanvasState,
  useHostTheme,
} from "cursor/canvas";

type Scenario = "start" | "stop" | "nrc";

type Actor = "c" | "dm" | "app" | "tp";

type SeqItem =
  | {
      kind: "msg";
      from: Actor;
      to: Actor;
      title: string;
      wire: string;
      note?: string;
      periodic?: boolean;
    }
  | { kind: "note"; on: Actor; title: string; detail: string }
  | { kind: "loop"; label: string };

const ACTORS: Array<{ id: Actor; label: string }> = [
  { id: "c", label: "Client（测试仪）" },
  { id: "dm", label: "DM（Diagnostic Server）" },
  { id: "app", label: "应用（DID Read）" },
  { id: "tp", label: "周期传输通道" },
];

const SCENARIOS: Array<{ id: Scenario; label: string }> = [
  { id: "start", label: "启动周期发送" },
  { id: "stop", label: "stopSending" },
  { id: "nrc", label: "请求被拒绝" },
];

const SEQ: Record<Scenario, SeqItem[]> = {
  start: [
    {
      kind: "msg",
      from: "c",
      to: "dm",
      title: "ReadDataByPeriodicIdentifier 请求",
      wire: "2A 03 E3",
      note: "transmissionMode=sendAtFastRate；PDID E3 ≡ DID F2E3",
    },
    {
      kind: "note",
      on: "dm",
      title: "NRC 预检（ISO Figure 23）",
      detail: "长度 / F2xx / 模式 / 并发 / 会话·安全·环境 / payload",
    },
    {
      kind: "msg",
      from: "dm",
      to: "c",
      title: "初始正响应（仅 SID，无数据）",
      wire: "6A",
    },
    {
      kind: "note",
      on: "dm",
      title: "[SWS_DM_01054] 先 6A 再开周期",
      detail: "已接受后不得再对该调度发 NRC（ISO §11.5.1）",
    },
    { kind: "loop", label: "每个 fast 周期（AP 仅 scheduler type 1：到期后发完该速率全部 PDID）" },
    {
      kind: "msg",
      from: "dm",
      to: "app",
      title: "读取 DID F2E3",
      wire: "ara::diag DataIdentifier / GenericDataIdentifier",
    },
    {
      kind: "msg",
      from: "app",
      to: "dm",
      title: "返回 dataRecord",
      wire: "当前值（厂商定义）",
    },
    {
      kind: "msg",
      from: "dm",
      to: "tp",
      title: "PeriodicTransmit",
      wire: "UdsTransportProtocolPeriodicHandler",
      periodic: true,
    },
    {
      kind: "msg",
      from: "tp",
      to: "c",
      title: "周期数据包（无正响应 SID、无 A_PCI）",
      wire: "E3 <dataRecord…>",
      periodic: true,
      note: "不是 6A；首字节就是 PDID",
    },
  ],
  stop: [
    {
      kind: "msg",
      from: "c",
      to: "dm",
      title: "停止全部已调度 PDID",
      wire: "2A 04",
      note: "也可 2A 04 E3 只停列出的 PDID；无 PDID 时最短 2 字节",
    },
    {
      kind: "note",
      on: "dm",
      title: "[SWS_DM_01051] / [SWS_DM_01052]",
      detail: "无 PDID 停全部；列出的全不支持则 NRC 0x31",
    },
    {
      kind: "msg",
      from: "dm",
      to: "c",
      title: "初始正响应（仍仅 SID）",
      wire: "6A",
    },
    {
      kind: "note",
      on: "tp",
      title: "周期通道不再发送该 Client 的 PDID",
      detail: "进入 DefaultSession 时也会停全部（[SWS_DM_01059]）",
    },
  ],
  nrc: [
    {
      kind: "msg",
      from: "c",
      to: "dm",
      title: "请求（示例：无一 PDID 受支持）",
      wire: "2A 03 FF",
    },
    {
      kind: "note",
      on: "dm",
      title: "在发出 6A 之前失败 → 负响应",
      detail: "0x13 长度；0x31 范围；0x33 安全；0x14 过长；0x22 条件",
    },
    {
      kind: "msg",
      from: "dm",
      to: "c",
      title: "负响应",
      wire: "7F 2A 31",
      note: "requestOutOfRange；不会启动调度器",
    },
  ],
};

function SequenceDiagram({ scenario }: { scenario: Scenario }) {
  const theme = useHostTheme();
  const items = SEQ[scenario];
  const xs: Record<Actor, number> = { c: 130, dm: 390, app: 650, tp: 910 };
  const width = 1040;
  const headTop = 8;
  const headH = 36;
  const gap = 10;
  const msgH = 56;
  const noteH = 52;
  const loopH = 28;

  let cursor = headTop + headH + 20;
  const placed = items.map((item) => {
    const h = item.kind === "msg" ? msgH : item.kind === "note" ? noteH : loopH;
    const y = cursor;
    cursor += h + gap;
    return { item, y, h };
  });
  const height = cursor + 12;

  const muted = theme.stroke.tertiary;
  const line = theme.stroke.secondary;
  const accent = theme.accent.primary;
  const periodicColor = theme.text.secondary;

  return (
    <div style={{ overflowX: "auto" }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        style={{ minWidth: 800, display: "block" }}
        role="img"
        aria-label="UDS 0x2A 请求时序"
      >
        <defs>
          <marker
            id="u2a-arrow-accent"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 z" fill={accent} />
          </marker>
          <marker
            id="u2a-arrow-line"
            markerWidth="8"
            markerHeight="8"
            refX="7"
            refY="4"
            orient="auto"
          >
            <path d="M0,0 L8,4 L0,8 z" fill={periodicColor} />
          </marker>
        </defs>

        {ACTORS.map((a) => (
          <g key={a.id}>
            <rect
              x={xs[a.id] - 108}
              y={headTop}
              width={216}
              height={headH}
              rx={6}
              fill={theme.fill.secondary}
              stroke={line}
            />
            <text
              x={xs[a.id]}
              y={headTop + headH / 2 + 4}
              textAnchor="middle"
              fontSize={12}
              fontWeight={600}
              fill={theme.text.primary}
            >
              {a.label}
            </text>
            <line
              x1={xs[a.id]}
              y1={headTop + headH}
              x2={xs[a.id]}
              y2={height - 6}
              stroke={muted}
              strokeDasharray="4 4"
            />
          </g>
        ))}

        {placed.map(({ item, y, h }, i) => {
          if (item.kind === "loop") {
            return (
              <g key={i}>
                <rect
                  x={24}
                  y={y}
                  width={width - 48}
                  height={h}
                  rx={4}
                  fill={theme.fill.tertiary}
                  stroke={muted}
                />
                <text
                  x={width / 2}
                  y={y + h / 2 + 4}
                  textAnchor="middle"
                  fontSize={11}
                  fill={theme.text.secondary}
                >
                  {item.label}
                </text>
              </g>
            );
          }

          if (item.kind === "note") {
            const x = xs[item.on];
            return (
              <g key={i}>
                <rect
                  x={x - 140}
                  y={y}
                  width={280}
                  height={h}
                  rx={4}
                  fill={theme.fill.tertiary}
                  stroke={muted}
                />
                <text
                  x={x}
                  y={y + 18}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={600}
                  fill={theme.text.primary}
                >
                  {item.title}
                </text>
                <text
                  x={x}
                  y={y + 34}
                  textAnchor="middle"
                  fontSize={9}
                  fill={theme.text.secondary}
                >
                  {item.detail}
                </text>
              </g>
            );
          }

          const fromX = xs[item.from];
          const toX = xs[item.to];
          const dir = toX > fromX ? 1 : -1;
          const arrowY = y + 38;
          const start = fromX + dir * 12;
          const end = toX - dir * 12;
          const color = item.periodic ? periodicColor : accent;
          const marker = item.periodic ? "url(#u2a-arrow-line)" : "url(#u2a-arrow-accent)";
          const dash = item.periodic ? "6 4" : undefined;

          return (
            <g key={i}>
              <text
                x={(fromX + toX) / 2}
                y={y + 14}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill={theme.text.primary}
              >
                {item.title}
              </text>
              <text
                x={(fromX + toX) / 2}
                y={y + 28}
                textAnchor="middle"
                fontSize={11}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                fill={color}
              >
                {item.wire}
              </text>
              <line
                x1={start}
                y1={arrowY}
                x2={end}
                y2={arrowY}
                stroke={color}
                strokeWidth={1.5}
                strokeDasharray={dash}
                markerEnd={marker}
              />
              {item.note ? (
                <text
                  x={(fromX + toX) / 2}
                  y={arrowY + 14}
                  textAnchor="middle"
                  fontSize={10}
                  fill={theme.text.tertiary}
                >
                  {item.note}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Uds02APeriodicReadSequence() {
  const [scenario, setScenario] = useCanvasState<Scenario>("uds-0x2a-scenario", "start");

  return (
    <Stack gap={20}>
      <Stack gap={6}>
        <H1>UDS 0x2A 请求时序</H1>
        <Text tone="secondary">
          ReadDataByPeriodicIdentifier。权威：ISO 14229-1:2020 §11.5；AP 实现：SWS Diagnostics
          R25-11 §7.3.2.8.12。示例 PDID E3 对应 DID F2E3。
        </Text>
      </Stack>

      <Grid columns={3} gap={12}>
        <Stat value="请求 2A" label="SID + transmissionMode + PDID(s)" />
        <Stat value="确认 6A" label="仅 SID，不含 dataRecord" tone="success" />
        <Stat value="周期包无 SID" label="PDID + dataRecord；不是 6A" tone="warning" />
      </Grid>

      <Row gap={8} wrap>
        <Button
          variant={scenario === "start" ? "primary" : "secondary"}
          onClick={() => setScenario("start")}
        >
          启动周期发送
        </Button>
        <Button
          variant={scenario === "stop" ? "primary" : "secondary"}
          onClick={() => setScenario("stop")}
        >
          stopSending
        </Button>
        <Button
          variant={scenario === "nrc" ? "primary" : "secondary"}
          onClick={() => setScenario("nrc")}
        >
          请求被拒绝
        </Button>
      </Row>

      <Card>
        <CardHeader
          trailing={
            <Row gap={6}>
              <Pill tone="info" size="sm">
                实线 = 诊断会话
              </Pill>
              <Pill size="sm">虚线 = 周期通道</Pill>
            </Row>
          }
        >
          时序（当前：{SCENARIOS.find((s) => s.id === scenario)?.label}）
        </CardHeader>
        <CardBody>
          <SequenceDiagram scenario={scenario} />
        </CardBody>
      </Card>

      {scenario === "start" ? (
        <Callout tone="info" title="与 0x22 的分界">
          0x22 是一次请求 → 一次 62 + DID + 数据。0x2A
          先用 6A 接受调度，数据走另一条周期通道、且报文不以 6A 开头。AP 仅 scheduler
          type 1；DefaultSession 会停掉全部 PDID。
        </Callout>
      ) : null}

      {scenario === "stop" ? (
        <Callout tone="warning" title="stopSending 不是 SubFunction">
          transmissionMode 0x04 是数据参数。不支持 SPRMIB；非法值回 NRC 0x31，不是
          0x12。
        </Callout>
      ) : null}

      {scenario === "nrc" ? (
        <Callout tone="danger" title="负响应只发生在接受之前">
          一旦已发 6A，ISO 禁止再对这次已接受的周期流发 NRC。读数据失败时 AP
          跳过该周期该 PDID（[SWS_DM_01055]），不断会话。
        </Callout>
      ) : null}

      <H2>线格式对照</H2>
      <Table
        headers={["方向", "报文", "含义"]}
        rows={[
          ["C→S", "2A 03 E3", "fast rate，调度 PDID E3（DID F2E3）"],
          ["S→C", "6A", "接受；无数据"],
          ["S→C（周期）", "E3 <data…>", "周期值；无 SID"],
          ["C→S", "2A 04", "停止全部"],
          ["C→S", "2A 04 E3", "只停 E3"],
          ["S→C", "7F 2A 31", "接受前失败（例：ROOR）"],
        ]}
      />

      <Text size="small" tone="tertiary">
        来源：ISO 14229-1:2020 Table 218–223；AP [SWS_DM_01040]–[SWS_DM_01063]。Markdown
        仅检索，不以 MinerU 单次匹配为准。
      </Text>
    </Stack>
  );
}
