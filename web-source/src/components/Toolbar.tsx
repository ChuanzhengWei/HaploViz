import {
  AlignHorizontalDistributeCenter,
  AlignHorizontalSpaceAround,
  AlignVerticalDistributeCenter,
  AlignVerticalSpaceAround,
  Download,
  FileInput,
  FolderOpen,
  Grid2X2,
  Pin,
  PinOff,
  RefreshCcw,
  Redo2,
  Scan,
  Undo2,
} from "lucide-react";
import type { ReactNode } from "react";

type ToolbarProps = {
  projectTitle: string;
  canUndo: boolean;
  canRedo: boolean;
  selectedCount: number;
  selectedPinned: boolean;
  onOpen: () => void;
  onImportState: () => void;
  onReset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onAutoLayout: () => void;
  onTogglePinned: () => void;
  onFit: () => void;
  onAlign: (direction: "horizontal" | "vertical") => void;
  onDistribute: (direction: "horizontal" | "vertical") => void;
  onExportJson: () => void;
  onExportState: () => void;
  onExportSvg: () => void;
  onExportPng: () => void;
};

function ToolButton({
  children,
  icon,
  onClick,
  disabled = false,
  title,
}: {
  children?: ReactNode;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title: string;
}) {
  return (
    <button
      className="tool-button"
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
    >
      {icon}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Toolbar(props: ToolbarProps) {
  const selectionDisabled = props.selectedCount < 2;
  const distributionDisabled = props.selectedCount < 3;
  return (
    <header className="toolbar">
      <div className="brand-block">
        <div className="brand-mark" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <strong>HaploViz</strong>
      </div>
      <div className="project-title" title={props.projectTitle}>
        {props.projectTitle}
      </div>
      <div className="toolbar-actions toolbar-actions-primary">
        <ToolButton
          icon={<FolderOpen size={18} />}
          onClick={props.onOpen}
          title="打开 HaploViz 项目文件"
        >
          项目
        </ToolButton>
        <ToolButton
          icon={<FileInput size={18} />}
          onClick={props.onImportState}
          title="导入 HaploViz 编辑状态文件"
        >
          状态
        </ToolButton>
        <ToolButton
          icon={<RefreshCcw size={18} />}
          onClick={props.onReset}
          title="一键还原为当前项目的初始状态"
        >
          还原
        </ToolButton>
        <ToolButton
          icon={<Undo2 size={18} />}
          onClick={props.onUndo}
          disabled={!props.canUndo}
          title="撤销布局操作"
        />
        <ToolButton
          icon={<Redo2 size={18} />}
          onClick={props.onRedo}
          disabled={!props.canRedo}
          title="重做布局操作"
        />
        <ToolButton
          icon={<Grid2X2 size={18} />}
          onClick={props.onAutoLayout}
          title="根据节点大小和边距离进行自适应布局"
        >
          布局
        </ToolButton>
        <ToolButton
          icon={
            props.selectedPinned ? <PinOff size={18} /> : <Pin size={18} />
          }
          onClick={props.onTogglePinned}
          disabled={props.selectedCount === 0}
          title={
            props.selectedPinned
              ? "取消固定所选节点位置"
              : "固定所选节点位置"
          }
        />
        <ToolButton
          icon={<Scan size={18} />}
          onClick={props.onFit}
          title="使网络适应当前画布"
        >
          适应
        </ToolButton>
      </div>
      <div className="toolbar-actions toolbar-actions-align">
        <ToolButton
          icon={<AlignHorizontalSpaceAround size={18} />}
          onClick={() => props.onAlign("horizontal")}
          disabled={selectionDisabled}
          title="所选节点水平对齐"
        />
        <ToolButton
          icon={<AlignVerticalSpaceAround size={18} />}
          onClick={() => props.onAlign("vertical")}
          disabled={selectionDisabled}
          title="所选节点垂直对齐"
        />
        <ToolButton
          icon={<AlignHorizontalDistributeCenter size={18} />}
          disabled={distributionDisabled}
          onClick={() => props.onDistribute("horizontal")}
          title="所选节点横向等距分布"
        />
        <ToolButton
          icon={<AlignVerticalDistributeCenter size={18} />}
          disabled={distributionDisabled}
          onClick={() => props.onDistribute("vertical")}
          title="所选节点纵向等距分布"
        />
      </div>
      <details className="export-menu">
        <summary>
          <Download size={18} />
          <span>导出</span>
        </summary>
        <div className="export-popover">
          <button
            type="button"
            onClick={(event) => {
              props.onExportSvg();
              event.currentTarget.closest("details")?.removeAttribute("open");
            }}
          >
            SVG 矢量图
          </button>
          <button
            type="button"
            onClick={(event) => {
              props.onExportPng();
              event.currentTarget.closest("details")?.removeAttribute("open");
            }}
          >
            PNG 图片
          </button>
          <button
            type="button"
            onClick={(event) => {
              props.onExportState();
              event.currentTarget.closest("details")?.removeAttribute("open");
            }}
          >
            编辑状态文件
          </button>
          <button
            type="button"
            onClick={(event) => {
              props.onExportJson();
              event.currentTarget.closest("details")?.removeAttribute("open");
            }}
          >
            编辑后完整项目
          </button>
        </div>
      </details>
    </header>
  );
}
