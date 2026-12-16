"use client";

import React, { useState, useRef, useEffect } from 'react';
import { useAppStore, isDescendant, sortSiblingPages } from '@/lib/store';
import { 
  FileText, 
  KanbanSquare,
  Plus,
  ChevronRight,
  ChevronDown,
  Trash2,
  TableProperties,
  LayoutTemplate,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  GripVertical,
  Download,
  Upload,
  Check,
  X
} from 'lucide-react';
import { Page, ViewType, WorkspaceBackup } from '@/lib/types';
import { cn, downloadWorkspaceBackup, parseWorkspaceBackup, DEFAULT_PAGE_TITLES, getDefaultPageTitle, isDefaultPageTitle } from '@/lib/utils';
import { TemplatesModal } from './modals/TemplatesModal';

type DropTarget =
  | { targetId: string; position: 'before' | 'inside' | 'after' }
  | { targetId: 'ROOT'; position: 'root' }
  | null;

export function Sidebar() {
  const {
    pages,
    activePageId,
    expandedIds,
    setActivePage,
    createPage,
    updatePage,
    deletePage,
    movePage,
    toggleExpanded,
    setExpanded,
    importWorkspace,
  } = useAppStore();

  const [showTemplates, setShowTemplates] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [addMenuPageId, setAddMenuPageId] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget>(null);
  const [exportSaved, setExportSaved] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    backup: WorkspaceBackup;
  } | null>(null);

  const hoverExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverTargetIdRef = useRef<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (editingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (!addMenuPageId) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuPageId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddMenuPageId(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [addMenuPageId]);

  useEffect(() => {
    return () => {
      if (hoverExpandTimerRef.current) {
        clearTimeout(hoverExpandTimerRef.current);
      }
    };
  }, []);

  const clearHoverExpandTimer = () => {
    if (hoverExpandTimerRef.current) {
      clearTimeout(hoverExpandTimerRef.current);
      hoverExpandTimerRef.current = null;
    }
    hoverTargetIdRef.current = null;
  };

  const rootPages = sortSiblingPages(
    Object.values(pages).filter((p) => !p.parentId)
  );

  const handleToggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    toggleExpanded(id);
  };

  const currentIcon = (type: ViewType, isExpanded: boolean) => {
    if (type === 'folder') {
      return isExpanded ? (
        <FolderOpen className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
      ) : (
        <Folder className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
      );
    }
    if (type === 'document') return <FileText className="w-4 h-4" />;
    if (type === 'kanban') return <KanbanSquare className="w-4 h-4" />;
    if (type === 'grid') return <TableProperties className="w-4 h-4" />;
    return <FileText className="w-4 h-4" />;
  };

  const handleCreatePage = (type: ViewType, parentId: string | null = null) => {
    const newId = createPage(DEFAULT_PAGE_TITLES[type], type, parentId);
    setAddMenuPageId(null);
    if (type === 'folder') {
      setEditingId(newId);
      setEditingTitle('');
    }
  };

  const startRename = (page: Page, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setAddMenuPageId(null);
    setEditingId(page.id);
    setEditingTitle(isDefaultPageTitle(page.title) ? '' : page.title);
  };

  const commitRename = () => {
    if (!editingId) return;
    const trimmed = editingTitle.trim();
    if (trimmed) {
      updatePage(editingId, { title: trimmed });
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingTitle('');
  };

  const canDropOnTarget = (sourceId: string | null, targetId: string): boolean => {
    if (!sourceId || sourceId === targetId) return false;
    if (isDescendant(pages, sourceId, targetId)) return false;
    return true;
  };

  const handleDragStart = (pageId: string, e: React.DragEvent) => {
    setAddMenuPageId(null);
    setDraggedId(pageId);
    e.dataTransfer.setData('text/plain', pageId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    clearHoverExpandTimer();
    setDraggedId(null);
    setDropTarget(null);
  };

  const handleRowDragOver = (
    page: Page,
    isExpanded: boolean,
    hasChildren: boolean,
    e: React.DragEvent
  ) => {
    if (!canDropOnTarget(draggedId, page.id)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';

    const rect = e.currentTarget.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    const ratio = rect.height > 0 ? offsetY / rect.height : 0.5;

    let position: 'before' | 'inside' | 'after';
    if (ratio < 0.25) {
      position = 'before';
    } else if (ratio > 0.75 && !(page.type === 'folder' && isExpanded && hasChildren)) {
      position = 'after';
    } else {
      position = 'inside';
    }

    setDropTarget((prev) => {
      if (prev && prev.targetId === page.id && prev.position === position) {
        return prev;
      }
      return { targetId: page.id, position };
    });

    if (position === 'inside' && !isExpanded) {
      if (hoverTargetIdRef.current !== page.id) {
        clearHoverExpandTimer();
        hoverTargetIdRef.current = page.id;
        hoverExpandTimerRef.current = setTimeout(() => {
          setExpanded(page.id, true);
          hoverTargetIdRef.current = null;
        }, 450);
      }
    } else {
      clearHoverExpandTimer();
    }
  };

  const handleRowDrop = (page: Page, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    clearHoverExpandTimer();

    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    if (!canDropOnTarget(sourceId, page.id)) {
      setDraggedId(null);
      setDropTarget(null);
      return;
    }

    const position =
      dropTarget && dropTarget.targetId === page.id && dropTarget.position !== 'root'
        ? dropTarget.position
        : 'inside';

    if (position === 'inside') {
      movePage(sourceId, page.id);
    } else {
      const targetParentId = page.parentId ?? null;
      const siblingsWithoutSource = sortSiblingPages(
        Object.values(pages).filter(
          (p) => (p.parentId ?? null) === targetParentId && p.id !== sourceId
        )
      );
      const targetIdx = siblingsWithoutSource.findIndex((p) => p.id === page.id);
      const insertIdx =
        targetIdx === -1
          ? siblingsWithoutSource.length
          : position === 'before'
          ? targetIdx
          : targetIdx + 1;
      movePage(sourceId, targetParentId, insertIdx);
    }

    setDraggedId(null);
    setDropTarget(null);
  };

  const handleEmptyFolderDragOver = (folderId: string, e: React.DragEvent) => {
    if (!canDropOnTarget(draggedId, folderId)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    setDropTarget((prev) =>
      prev && prev.targetId === folderId && prev.position === 'inside'
        ? prev
        : { targetId: folderId, position: 'inside' }
    );
  };

  const handleEmptyFolderDrop = (folderId: string, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    clearHoverExpandTimer();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    if (canDropOnTarget(sourceId, folderId)) {
      movePage(sourceId, folderId);
    }
    setDraggedId(null);
    setDropTarget(null);
  };

  const handleRootDragOver = (e: React.DragEvent) => {
    if (!draggedId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    clearHoverExpandTimer();
    setDropTarget((prev) =>
      prev && prev.targetId === 'ROOT' ? prev : { targetId: 'ROOT', position: 'root' }
    );
  };

  const handleRootDrop = (e: React.DragEvent) => {
    e.preventDefault();
    clearHoverExpandTimer();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    if (sourceId && pages[sourceId]) {
      movePage(sourceId, null);
    }
    setDraggedId(null);
    setDropTarget(null);
  };

  const handleExportWorkspace = () => {
    setImportError(null);
    downloadWorkspaceBackup({
      app: 'authion',
      version: 1,
      exportedAt: new Date().toISOString(),
      pages,
      expandedIds,
      activePageId,
    });
    setExportSaved(true);
    setTimeout(() => setExportSaved(false), 2000);
  };

  const handleImportFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file still fires onChange
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const text = await file.text();
      const backup = parseWorkspaceBackup(text);
      setPendingImport({ fileName: file.name, backup });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to read backup file.');
    }
  };

  const confirmImport = (mode: 'replace' | 'merge') => {
    if (!pendingImport) return;
    importWorkspace(pendingImport.backup, mode);
    setPendingImport(null);
    setImportError(null);
  };

  const renderPageTree = (page: Page, level = 0) => {
    const children = sortSiblingPages(
      Object.values(pages).filter((p) => p.parentId === page.id)
    );
    const isFolder = page.type === 'folder';
    const hasChildren = children.length > 0;
    const isExpanded = !!expandedIds[page.id];
    const isActive = !isFolder && activePageId === page.id;
    const isEditing = editingId === page.id;
    const isDragging = draggedId === page.id;
    const isDropBefore = dropTarget?.targetId === page.id && dropTarget.position === 'before';
    const isDropInside = dropTarget?.targetId === page.id && dropTarget.position === 'inside';
    const isDropAfter = dropTarget?.targetId === page.id && dropTarget.position === 'after';
    const showChevron = isFolder || hasChildren;

    return (
      <div key={page.id} className="w-full relative">
        {isDropBefore && (
          <div
            style={{ left: `${level * 12 + 12}px` }}
            className="absolute right-2 -top-0.5 h-0.5 bg-indigo-500 rounded-full z-20 pointer-events-none"
          >
            <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 -mt-0.5 -ml-0.5" />
          </div>
        )}

        <div
          draggable={!isEditing}
          onDragStart={(e) => handleDragStart(page.id, e)}
          onDragEnd={handleDragEnd}
          onDragOver={(e) => handleRowDragOver(page, isExpanded, hasChildren, e)}
          onDrop={(e) => handleRowDrop(page, e)}
          onClick={() => {
            if (isEditing) return;
            if (isFolder) {
              toggleExpanded(page.id);
            } else {
              setActivePage(page.id);
            }
          }}
          onDoubleClick={(e) => {
            if (isFolder) startRename(page, e);
          }}
          style={{ paddingLeft: `${level * 12 + 6}px` }}
          className={cn(
            "group flex items-center justify-between py-1.5 pr-2 cursor-pointer text-sm rounded-md transition-colors mb-0.5 select-none",
            isFolder ? "font-semibold text-slate-700 dark:text-slate-200" : "font-medium",
            isActive
              ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-l-2 border-indigo-600 rounded-l-none"
              : "text-slate-600 dark:text-slate-400 border-l-2 border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/70",
            isDragging && "opacity-40",
            isDropInside && "bg-indigo-50 dark:bg-indigo-900/40 ring-1 ring-inset ring-indigo-500"
          )}
        >
          <div className="flex items-center space-x-1.5 overflow-hidden flex-1 min-w-0">
            <GripVertical className="w-3 h-3 shrink-0 text-slate-300 dark:text-slate-600 opacity-0 group-hover:opacity-100 cursor-grab active:cursor-grabbing transition-opacity" />
            <button
              type="button"
              onClick={(e) => handleToggleExpand(page.id, e)}
              className={cn(
                "p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0",
                showChevron ? "opacity-100" : "opacity-0 pointer-events-none"
              )}
              disabled={!showChevron}
              title={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="shrink-0">
              {page.icon ? page.icon : currentIcon(page.type, isExpanded)}
            </span>

            {isEditing ? (
              <input
                ref={renameInputRef}
                type="text"
                value={editingTitle}
                onChange={(e) => setEditingTitle(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitRename();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    cancelRename();
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                placeholder={getDefaultPageTitle(page.type)}
                className="flex-1 min-w-0 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm px-1.5 py-0.5 rounded border border-indigo-500 placeholder-slate-400 dark:placeholder-slate-500 focus:placeholder-transparent focus:outline-none"
              />
            ) : (
              <span className="truncate">{page.title || getDefaultPageTitle(page.type)}</span>
            )}
          </div>

          {!isEditing && (
            <div className="hidden group-hover:flex items-center space-x-0.5 shrink-0 ml-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAddMenuPageId((prev) => (prev === page.id ? null : page.id));
                }}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                title={isFolder ? "Add item to project" : "Add subpage"}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => startRename(page, e)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                title={isFolder ? "Rename project" : "Rename page"}
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  deletePage(page.id);
                }}
                className="p-1 text-slate-400 hover:text-red-500 hover:bg-slate-200 dark:hover:bg-slate-700 rounded"
                title={isFolder ? "Delete project (keeps pages)" : "Delete page"}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Quick-add child menu */}
        {addMenuPageId === page.id && (
          <div
            ref={addMenuRef}
            onClick={(e) => e.stopPropagation()}
            className="absolute right-2 top-8 z-30 w-40 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg py-1 text-xs"
          >
            <button
              type="button"
              onClick={() => handleCreatePage('document', page.id)}
              className="w-full flex items-center space-x-2 px-3 py-1.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <FileText className="w-3.5 h-3.5 text-slate-500" />
              <span>New Document</span>
            </button>
            <button
              type="button"
              onClick={() => handleCreatePage('kanban', page.id)}
              className="w-full flex items-center space-x-2 px-3 py-1.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <KanbanSquare className="w-3.5 h-3.5 text-slate-500" />
              <span>New Board</span>
            </button>
            <button
              type="button"
              onClick={() => handleCreatePage('grid', page.id)}
              className="w-full flex items-center space-x-2 px-3 py-1.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <TableProperties className="w-3.5 h-3.5 text-slate-500" />
              <span>New Database</span>
            </button>
            <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
            <button
              type="button"
              onClick={() => handleCreatePage('folder', page.id)}
              className="w-full flex items-center space-x-2 px-3 py-1.5 text-left text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New Sub-project</span>
            </button>
          </div>
        )}

        {isDropAfter && (
          <div
            style={{ left: `${level * 12 + 12}px` }}
            className="absolute right-2 -bottom-0.5 h-0.5 bg-indigo-500 rounded-full z-20 pointer-events-none"
          >
            <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 -mt-0.5 -ml-0.5" />
          </div>
        )}

        {isExpanded && hasChildren && (
          <div className="mt-0.5">
            {children.map((child) => renderPageTree(child, level + 1))}
          </div>
        )}

        {isExpanded && isFolder && !hasChildren && (
          <div
            onDragOver={(e) => handleEmptyFolderDragOver(page.id, e)}
            onDrop={(e) => handleEmptyFolderDrop(page.id, e)}
            style={{ paddingLeft: `${(level + 1) * 12 + 24}px` }}
            className={cn(
              "py-1.5 pr-2 text-xs italic text-slate-400 dark:text-slate-500 rounded-md transition-colors",
              isDropInside && "text-indigo-600 dark:text-indigo-400 bg-indigo-50/60 dark:bg-indigo-900/20"
            )}
          >
            Empty — drag pages here
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-64 flex-shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 h-screen flex flex-col">
      {/* Brand Header */}
      <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center space-x-2.5">
        <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold shadow-xs">
          A
        </div>
        <div>
          <span className="font-semibold text-base tracking-tight text-slate-900 dark:text-slate-100 block leading-tight">Authion</span>
          <span className="text-[10px] text-slate-400 font-medium block">Local-first Workspace</span>
        </div>
      </div>

      <div className="px-3 py-3 flex-1 overflow-y-auto flex flex-col">
        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 px-1">Workspaces</h2>

        <div className="grid grid-cols-4 gap-1.5 mb-3">
          <button
            type="button"
            onClick={() => handleCreatePage('folder')}
            className="flex justify-center items-center py-1.5 text-xs font-medium text-indigo-600 bg-white border border-slate-200 rounded hover:bg-indigo-50 hover:border-indigo-200 dark:bg-slate-800 dark:border-slate-700 dark:text-indigo-400 dark:hover:bg-slate-700 shadow-sm cursor-pointer transition-colors"
            title="New Project Folder"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleCreatePage('document')}
            className="flex justify-center items-center py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700 shadow-sm cursor-pointer transition-colors"
            title="New Document"
          >
            <FileText className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleCreatePage('kanban')}
            className="flex justify-center items-center py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700 shadow-sm cursor-pointer transition-colors"
            title="New Kanban"
          >
            <KanbanSquare className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleCreatePage('grid')}
            className="flex justify-center items-center py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700 shadow-sm cursor-pointer transition-colors"
            title="New Database"
          >
            <TableProperties className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowTemplates(true)}
          className="w-full flex items-center justify-center space-x-2 py-2 mb-3 text-xs font-medium text-indigo-600 bg-indigo-50 border border-indigo-100 rounded-lg hover:bg-indigo-100 dark:bg-indigo-900/30 dark:border-indigo-800/50 dark:text-indigo-400 dark:hover:bg-indigo-900/50 transition-colors cursor-pointer"
        >
          <LayoutTemplate className="w-4 h-4" />
          <span>Browse Templates</span>
        </button>

        <div className="space-y-0.5">
          {rootPages.map((page) => renderPageTree(page))}
        </div>

        {/* Root drop zone for moving nested pages back to top level */}
        <div
          onDragOver={handleRootDragOver}
          onDrop={handleRootDrop}
          onDragLeave={() => {
            if (dropTarget?.targetId === 'ROOT') setDropTarget(null);
          }}
          className={cn(
            "flex-1 min-h-[72px] mt-2 rounded-lg transition-all flex items-start justify-center pt-3",
            draggedId && "border border-dashed border-slate-200 dark:border-slate-700",
            dropTarget?.targetId === 'ROOT' &&
              "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-900/30"
          )}
        >
          {draggedId && (
            <span
              className={cn(
                "text-[11px] font-medium pointer-events-none transition-colors",
                dropTarget?.targetId === 'ROOT'
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-slate-400 dark:text-slate-500"
              )}
            >
              Drop here to move to root
            </span>
          )}
        </div>
      </div>

      <div className="mt-auto p-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-500">
        <div className="flex items-center justify-between mb-2.5">
          <span>STORAGE: LOCAL</span>
          <div className="w-2 h-2 bg-green-500 rounded-full"></div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleExportWorkspace}
            className="flex items-center justify-center space-x-1.5 py-1.5 px-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="Download all projects and pages as a JSON backup"
          >
            {exportSaved ? (
              <>
                <Check className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                <span className="text-green-600 dark:text-green-400">Saved!</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center space-x-1.5 py-1.5 px-2 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title="Load projects and pages from a JSON backup"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFileSelected}
          className="hidden"
        />

        {importError && (
          <div className="mt-2 flex items-start justify-between gap-1.5 p-2 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800/60 text-[11px] text-red-600 dark:text-red-300">
            <span>{importError}</span>
            <button
              type="button"
              onClick={() => setImportError(null)}
              className="shrink-0 hover:text-red-800 dark:hover:text-red-100 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {pendingImport && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingImport(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Import Workspace Backup
              </h3>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(() => {
              const allItems = Object.values(pendingImport.backup.pages);
              const projectCount = allItems.filter((p) => p.type === 'folder').length;
              const pageCount = allItems.length - projectCount;
              return (
                <div className="text-sm text-slate-600 dark:text-slate-300 space-y-2 mb-5">
                  <p>
                    Ready to load{' '}
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {pendingImport.fileName}
                    </span>
                    :
                  </p>
                  <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200">
                    {projectCount} {projectCount === 1 ? 'project folder' : 'project folders'} &middot;{' '}
                    {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                  </div>
                  <p className="text-xs text-slate-400">
                    Choose whether to replace everything currently in this browser or merge the backup alongside your existing pages.
                  </p>
                </div>
              );
            })()}

            <div className="flex flex-col space-y-2">
              <button
                type="button"
                onClick={() => confirmImport('replace')}
                className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                Replace Current Workspace
              </button>
              <button
                type="button"
                onClick={() => confirmImport('merge')}
                className="w-full py-2 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors cursor-pointer"
              >
                Merge with Existing Pages
              </button>
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="w-full py-1.5 px-3 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showTemplates && (
        <TemplatesModal
          onClose={() => setShowTemplates(false)}
          onTemplateApplied={(parentId) => setExpanded(parentId, true)}
        />
      )}
    </div>
  );
}
