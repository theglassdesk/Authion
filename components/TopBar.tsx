"use client";

import React, { useState } from 'react';
import { useAppStore } from '@/lib/store';
import { Share, Sparkles, Sidebar as SidebarIcon, Sun, Moon, Download, ChevronRight, Folder } from 'lucide-react';
import LZString from 'lz-string';
import { AISettingsModal } from './modals/AISettingsModal';
import { htmlToMarkdown, downloadMarkdownFile, getDefaultPageTitle } from '@/lib/utils';

const ENABLE_EXTERNAL_SHARE = false;

export function TopBar() {
  const { toggleSidebar, activePageId, pages, aiSettings, theme, toggleTheme, setActivePage, setExpanded } = useAppStore();
  const [showShareCopied, setShowShareCopied] = useState(false);
  const [showExportToast, setShowExportToast] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);

  const activePage = activePageId ? pages[activePageId] : null;

  // Build ancestor breadcrumb trail (root -> ... -> parent)
  const ancestors = React.useMemo(() => {
    if (!activePage) return [];
    const trail: typeof activePage[] = [];
    const visited = new Set<string>([activePage.id]);
    let currentParentId = activePage.parentId;
    while (currentParentId && pages[currentParentId] && !visited.has(currentParentId)) {
      visited.add(currentParentId);
      const parent = pages[currentParentId];
      trail.unshift(parent);
      currentParentId = parent.parentId;
    }
    return trail;
  }, [activePage, pages]);

  const handleShare = () => {
    if (!activePage) return;
    
    // Create a shareable URL containing compressed JSON of the page
    const pageData = JSON.stringify(activePage);
    const compressed = LZString.compressToEncodedURIComponent(pageData);
    
    const url = new URL(window.location.href);
    url.searchParams.set('share', compressed);
    
    navigator.clipboard.writeText(url.toString());
    setShowShareCopied(true);
    setTimeout(() => setShowShareCopied(false), 2000);
  };

  const handleExportMarkdown = () => {
    if (!activePage || activePage.type !== 'document') return;
    const markdown = htmlToMarkdown(activePage.content || '');
    downloadMarkdownFile(activePage.title || 'document', markdown);
    setShowExportToast(true);
    setTimeout(() => setShowExportToast(false), 2000);
  };

  return (
    <>
      <div className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between px-6 sticky top-0 z-10 shrink-0">
        <div className="flex items-center space-x-4">
          <button 
            onClick={toggleSidebar}
            className="p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
            title="Toggle Sidebar"
          >
            <SidebarIcon className="w-5 h-5" />
          </button>

          {activePage && (
            <div className="flex items-center text-sm font-medium text-slate-700 dark:text-slate-200 space-x-1.5 min-w-0">
              {ancestors.map((ancestor) => (
                <React.Fragment key={ancestor.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (ancestor.type === 'folder') {
                        setExpanded(ancestor.id, true);
                      } else {
                        setActivePage(ancestor.id);
                      }
                    }}
                    className="flex items-center space-x-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors truncate max-w-[140px] cursor-pointer"
                    title={ancestor.title || getDefaultPageTitle(ancestor.type)}
                  >
                    {ancestor.type === 'folder' ? (
                      <Folder className="w-3.5 h-3.5 shrink-0 text-indigo-400" />
                    ) : (
                      <span className="shrink-0">{ancestor.icon || '📄'}</span>
                    )}
                    <span className="truncate">{ancestor.title || getDefaultPageTitle(ancestor.type)}</span>
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                </React.Fragment>
              ))}
              <div className="flex items-center space-x-1.5 truncate">
                <span>{activePage.icon || '📄'}</span>
                <span className="truncate">{activePage.title || getDefaultPageTitle(activePage.type)}</span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center space-x-2.5">
          {/* Light / Dark Mode Toggle */}
          <button
            onClick={toggleTheme}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md text-xs font-medium transition-colors shadow-2xs cursor-pointer"
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-500" />
                <span>Dark Mode</span>
              </>
            )}
          </button>

          {activePage?.type === 'document' && (
            <button
              onClick={handleExportMarkdown}
              className="flex items-center space-x-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md text-xs font-medium transition-colors shadow-2xs cursor-pointer"
              title="Export current document as Markdown file (.md)"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>{showExportToast ? 'Exported!' : 'Export .md'}</span>
            </button>
          )}

          {ENABLE_EXTERNAL_SHARE && (
            <button
              onClick={handleShare}
              className="flex items-center space-x-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md text-xs font-medium transition-colors shadow-2xs cursor-pointer"
            >
              <Share className="w-3.5 h-3.5" />
              <span>{showShareCopied ? 'Copied Link!' : 'Share Page'}</span>
            </button>
          )}

          <button 
            onClick={() => setShowAiModal(true)}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-md text-xs font-semibold hover:bg-indigo-700 transition-colors shadow-2xs cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Tools</span>
            <span className="text-[10px] bg-indigo-500/80 px-1.5 py-0.2 rounded font-mono ml-0.5">
              {aiSettings?.provider || 'Google'}
            </span>
          </button>
        </div>
      </div>

      {showAiModal && <AISettingsModal onClose={() => setShowAiModal(false)} />}
    </>
  );
}
