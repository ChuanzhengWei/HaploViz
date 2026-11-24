import { FileJson2, FolderOpen } from "lucide-react";

type EmptyWorkspaceProps = {
  error?: string | null;
  onOpen: () => void;
};

export function EmptyWorkspace({ error, onOpen }: EmptyWorkspaceProps) {
  return (
    <div className="empty-app">
      <header className="empty-topbar">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <strong>HaploViz</strong>
        </div>
        <span>单倍型网络可视化编辑器</span>
      </header>
      <main className="empty-workspace">
        <div className="empty-file-mark" aria-hidden="true">
          <FileJson2 size={38} strokeWidth={1.6} />
        </div>
        <h1>导入项目后开始编辑</h1>
        <p>
          请选择 HaploViz Python 计算端生成的项目 JSON 文件。文件可以使用任意名称，
          数据只在当前浏览器中处理，不会上传。
        </p>
        <button className="primary-action" type="button" onClick={onOpen}>
          <FolderOpen size={19} />
          导入项目文件
        </button>
        {error ? <div className="empty-error">{error}</div> : null}
      </main>
      <footer className="empty-status">
        空白工作区 · 未加载任何默认数据
      </footer>
    </div>
  );
}
