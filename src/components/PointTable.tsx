import type { InjectionPoint } from "../types";
import { formatBytes, shortPath } from "../lib/format";
import Badge from "./Badge";

export interface PointTableProps {
  points: InjectionPoint[];
  onReveal?: (path: string) => void;
}

export default function PointTable({ points, onReveal }: PointTableProps) {
  if (points.length === 0) {
    return <p className="hint-text">该客户端没有可写的注入点。</p>;
  }
  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th>注入点</th>
            <th>路径</th>
            <th>状态</th>
            <th>提示词</th>
            <th className="cell-tight">大小</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point, index) => (
            <tr key={`${point.label}-${index}`}>
              <td className="cell-strong">{point.label}</td>
              <td>
                <button
                  type="button"
                  className="path-cell"
                  style={{ background: "none", border: 0, textAlign: "left", cursor: point.exists ? "pointer" : "default" }}
                  title={point.path}
                  onClick={() => onReveal?.(point.path)}
                  disabled={!point.exists}
                >
                  {shortPath(point.path, 46)}
                </button>
              </td>
              <td>
                <span className="row-tight wrap">
                  {point.hasBlock ? <Badge tone="ok">已注入</Badge> : <Badge>未写入</Badge>}
                  {point.legacy ? <Badge tone="warn">旧标记</Badge> : null}
                  {!point.exists ? <Badge tone="danger">缺失</Badge> : null}
                </span>
              </td>
              <td className="muted prompt-cell" title={point.promptName}>
                {point.promptName ?? "—"}
              </td>
              <td className="cell-tight mono muted">{point.hasBlock ? formatBytes(point.bytes) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
