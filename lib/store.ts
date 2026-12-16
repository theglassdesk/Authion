import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { Page, KanbanData, GridData, AISettings, WorkspaceBackup } from './types';
import { v4 as uuidv4 } from 'uuid';
import { ensureHtmlContent } from './utils';

export function isDescendant(
  pages: Record<string, Page>,
  ancestorId: string,
  possibleDescendantId: string | null
): boolean {
  let currentId = possibleDescendantId;
  const visited = new Set<string>();
  while (currentId) {
    if (currentId === ancestorId) return true;
    if (visited.has(currentId)) break;
    visited.add(currentId);
    currentId = pages[currentId]?.parentId ?? null;
  }
  return false;
}

export function sortSiblingPages(pages: Page[]): Page[] {
  return [...pages].sort((a, b) => {
    const orderA = a.order ?? a.createdAt;
    const orderB = b.order ?? b.createdAt;
    if (orderA !== orderB) return orderA - orderB;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id.localeCompare(b.id);
  });
}

interface AppState {
  pages: Record<string, Page>;
  activePageId: string | null;
  expandedIds: Record<string, boolean>;
  sidebarOpen: boolean;
  theme: 'light' | 'dark';
  aiSettings: AISettings;
  createPage: (title: string, type: Page['type'], parentId?: string | null) => string;
  updatePage: (id: string, updates: Partial<Page>) => void;
  deletePage: (id: string) => void;
  movePage: (pageId: string, newParentId: string | null, targetIndex?: number) => void;
  toggleExpanded: (id: string) => void;
  setExpanded: (id: string, isExpanded: boolean) => void;
  setActivePage: (id: string | null) => void;
  toggleSidebar: () => void;
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  importSharedPage: (page: Page) => void;
  importWorkspace: (
    backup: Pick<WorkspaceBackup, 'pages' | 'expandedIds' | 'activePageId'>,
    mode: 'replace' | 'merge'
  ) => void;
  setAiSettings: (settings: Partial<AISettings>) => void;
}

const defaultWelcomePageId = 'welcome-page-default-id';

const defaultWelcomePageHtml = `<h1>Welcome to Authion</h1>
<p>Authion is a local-first, open-source alternative to Notion and AppFlowy crafted specifically for writers, researchers, and creators.</p>
<h2>✨ Core Capabilities</h2>
<ul>
  <li><p><strong>Local-First Storage</strong>: All documents, databases, and Kanban boards stay securely in your browser's local storage.</p></li>
  <li><p><strong>Markdown Export</strong>: Export any document anytime as a clean <code>.md</code> file to back up or use with other tools.</p></li>
  <li><p><strong>Privacy Focused</strong>: Connect to private local LLMs (Ollama) or secure cloud providers (Gemini, OpenAI, OpenRouter).</p></li>
  <li><p><strong>Modular Blocks</strong>: Type <code>/</code> anywhere on a blank line to insert headings, task lists, code, and images.</p></li>
</ul>
<h2>📋 Getting Started Checklist</h2>
<ul data-type="taskList">
  <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked /></label><div><p>Launch Authion workspace</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox" /></label><div><p>Try the Slash Command Menu by typing <code>/</code></p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox" /></label><div><p>Export your document as a Markdown file (.md)</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox" /></label><div><p>Create a new Kanban Board or Database from the sidebar</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox" /></label><div><p>Configure your AI provider in the AI Tools dialog</p></div></li>
  <li data-type="taskItem" data-checked="false"><label><input type="checkbox" /></label><div><p>Share a page via compressed snapshot URL</p></div></li>
</ul>
<blockquote><p>"The scariest moment is always just before you start. After that, things can only get better." — Stephen King</p></blockquote>`;

const defaultWelcomePage: Page = {
  id: defaultWelcomePageId,
  title: 'Welcome to Authion',
  icon: '👋',
  type: 'document',
  parentId: null,
  content: defaultWelcomePageHtml,
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      pages: {
        [defaultWelcomePageId]: defaultWelcomePage,
      },
      activePageId: defaultWelcomePageId,
      expandedIds: {},
      sidebarOpen: true,
      theme: 'light',
      aiSettings: {
        provider: 'Google',
        model: 'gemini-2.5-flash',
        apiKey: '',
        localEndpoint: 'http://localhost:11434',
      },

      createPage: (title, type, parentId = null) => {
        const id = uuidv4();
        
        let initialContent = '';
        if (type === 'kanban') {
          const initData: KanbanData = {
            tasks: {},
            columns: {
              'todo': { id: 'todo', title: 'To Do', taskIds: [] },
              'in-progress': { id: 'in-progress', title: 'In Progress', taskIds: [] },
              'done': { id: 'done', title: 'Done', taskIds: [] }
            },
            columnOrder: ['todo', 'in-progress', 'done']
          };
          initialContent = JSON.stringify(initData);
        } else if (type === 'grid') {
          const initData: GridData = {
            columns: [
              { id: 'title', title: 'Name', type: 'text' },
              { id: 'status', title: 'Status', type: 'status', options: ['To Do', 'In Progress', 'Done'] },
              { id: 'date', title: 'Date', type: 'date' }
            ],
            rows: []
          };
          initialContent = JSON.stringify(initData);
        }

        const existingSiblings = Object.values(get().pages).filter(
          (p) => (p.parentId ?? null) === (parentId ?? null)
        );
        const nextOrder =
          existingSiblings.length > 0
            ? Math.max(...existingSiblings.map((p, idx) => p.order ?? idx)) + 1
            : 0;

        const now = Date.now();
        const newPage: Page = {
          id,
          title,
          type,
          parentId,
          order: nextOrder,
          content: initialContent,
          createdAt: now,
          updatedAt: now,
        };

        set((state) => {
          const nextExpanded = { ...state.expandedIds };
          if (parentId) {
            nextExpanded[parentId] = true;
          }
          if (type === 'folder') {
            nextExpanded[id] = true;
          }
          return {
            pages: { ...state.pages, [id]: newPage },
            activePageId: type === 'folder' ? state.activePageId : id,
            expandedIds: nextExpanded,
          };
        });
        
        return id;
      },

      updatePage: (id, updates) => set((state) => {
        const page = state.pages[id];
        if (!page) return state;
        return {
          pages: {
            ...state.pages,
            [id]: { ...page, ...updates, updatedAt: Date.now() }
          }
        };
      }),

      deletePage: (id) => set((state) => {
        const target = state.pages[id];
        if (!target) return state;

        const newPages = { ...state.pages };
        const nextExpanded = { ...state.expandedIds };

        if (target.type === 'folder') {
          // Safe delete: move direct children to the root level
          const rootSiblings = sortSiblingPages(
            Object.values(newPages).filter((p) => !p.parentId && p.id !== id)
          );
          let nextRootOrder =
            rootSiblings.length > 0
              ? Math.max(...rootSiblings.map((p, idx) => p.order ?? idx)) + 1
              : 0;

          const directChildren = sortSiblingPages(
            Object.values(newPages).filter((p) => p.parentId === id)
          );
          directChildren.forEach((child) => {
            newPages[child.id] = {
              ...child,
              parentId: null,
              order: nextRootOrder++,
              updatedAt: Date.now(),
            };
          });

          delete newPages[id];
          delete nextExpanded[id];

          return {
            pages: newPages,
            expandedIds: nextExpanded,
            activePageId: state.activePageId === id ? null : state.activePageId,
          };
        }

        // Recursive delete for regular pages and their nested subpages
        const toDelete = [id];
        let i = 0;
        while (i < toDelete.length) {
          const currentId = toDelete[i];
          Object.values(newPages).forEach(p => {
            if (p.parentId === currentId && !toDelete.includes(p.id)) {
              toDelete.push(p.id);
            }
          });
          i++;
        }

        toDelete.forEach(dictId => {
          delete newPages[dictId];
          delete nextExpanded[dictId];
        });

        return {
          pages: newPages,
          expandedIds: nextExpanded,
          activePageId:
            state.activePageId && toDelete.includes(state.activePageId)
              ? null
              : state.activePageId,
        };
      }),

      movePage: (pageId, newParentId, targetIndex) => set((state) => {
        const movingPage = state.pages[pageId];
        if (!movingPage) return state;
        if (pageId === newParentId) return state;
        if (newParentId && !state.pages[newParentId]) return state;
        if (newParentId && isDescendant(state.pages, pageId, newParentId)) return state;

        const normalizedParentId = newParentId ?? null;
        const siblings = sortSiblingPages(
          Object.values(state.pages).filter(
            (p) => (p.parentId ?? null) === normalizedParentId && p.id !== pageId
          )
        );

        const insertAt =
          targetIndex === undefined
            ? siblings.length
            : Math.max(0, Math.min(targetIndex, siblings.length));

        const updatedMovingPage: Page = {
          ...movingPage,
          parentId: normalizedParentId,
          updatedAt: Date.now(),
        };

        const orderedSiblings = [
          ...siblings.slice(0, insertAt),
          updatedMovingPage,
          ...siblings.slice(insertAt),
        ];

        const newPages = { ...state.pages };
        orderedSiblings.forEach((p, idx) => {
          newPages[p.id] = {
            ...p,
            order: idx,
          };
        });

        const nextExpanded = normalizedParentId
          ? { ...state.expandedIds, [normalizedParentId]: true }
          : state.expandedIds;

        return {
          pages: newPages,
          expandedIds: nextExpanded,
        };
      }),

      toggleExpanded: (id) => set((state) => ({
        expandedIds: {
          ...state.expandedIds,
          [id]: !state.expandedIds[id],
        },
      })),

      setExpanded: (id, isExpanded) => set((state) => ({
        expandedIds: {
          ...state.expandedIds,
          [id]: isExpanded,
        },
      })),

      setActivePage: (id) => set({ activePageId: id }),
      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      toggleTheme: () => set((state) => {
        const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
        if (typeof document !== 'undefined') {
          if (nextTheme === 'dark') {
            document.documentElement.classList.add('dark');
          } else {
            document.documentElement.classList.remove('dark');
          }
        }
        return { theme: nextTheme };
      }),
      setTheme: (theme) => set(() => {
        if (typeof document !== 'undefined') {
          if (theme === 'dark') {
            document.documentElement.classList.add('dark');
          } else {
            document.documentElement.classList.remove('dark');
          }
        }
        return { theme };
      }),
      
      importSharedPage: (page) => set((state) => {
        // give it a new ID to avoid collisions
        const newId = uuidv4();
        const newPage = { ...page, id: newId, parentId: null };
        return {
          pages: { ...state.pages, [newId]: newPage },
          activePageId: newId
        };
      }),

      importWorkspace: (backup, mode) => set((state) => {
        if (mode === 'replace') {
          const validActiveId =
            backup.activePageId &&
            backup.pages[backup.activePageId] &&
            backup.pages[backup.activePageId].type !== 'folder'
              ? backup.activePageId
              : Object.values(backup.pages).find((p) => p.type !== 'folder')?.id ?? null;

          return {
            pages: { ...backup.pages },
            expandedIds: { ...backup.expandedIds },
            activePageId: validActiveId,
          };
        }

        // Merge mode: remap IDs to avoid collisions while preserving hierarchy and order
        const idMap: Record<string, string> = {};
        Object.keys(backup.pages).forEach((oldId) => {
          idMap[oldId] = state.pages[oldId] ? uuidv4() : oldId;
        });

        const existingRoots = sortSiblingPages(
          Object.values(state.pages).filter((p) => !p.parentId)
        );
        let nextRootOrder =
          existingRoots.length > 0
            ? Math.max(...existingRoots.map((p, idx) => p.order ?? idx)) + 1
            : 0;

        const mergedPages: Record<string, Page> = { ...state.pages };
        const importedRoots = sortSiblingPages(
          Object.values(backup.pages).filter((p) => !p.parentId)
        );
        const importedRootOrderMap: Record<string, number> = {};
        importedRoots.forEach((p) => {
          importedRootOrderMap[p.id] = nextRootOrder++;
        });

        Object.values(backup.pages).forEach((page) => {
          const newId = idMap[page.id];
          const newParentId = page.parentId ? idMap[page.parentId] ?? null : null;
          mergedPages[newId] = {
            ...page,
            id: newId,
            parentId: newParentId,
            order: newParentId === null ? importedRootOrderMap[page.id] : page.order,
          };
        });

        const mergedExpanded: Record<string, boolean> = { ...state.expandedIds };
        Object.entries(backup.expandedIds).forEach(([oldId, isExp]) => {
          const mappedId = idMap[oldId];
          if (mappedId) {
            mergedExpanded[mappedId] = isExp;
          }
        });

        const nextActivePageId =
          state.activePageId && mergedPages[state.activePageId]
            ? state.activePageId
            : backup.activePageId && idMap[backup.activePageId]
            ? idMap[backup.activePageId]
            : Object.values(mergedPages).find((p) => p.type !== 'folder')?.id ?? null;

        return {
          pages: mergedPages,
          expandedIds: mergedExpanded,
          activePageId: nextActivePageId,
        };
      }),

      setAiSettings: (settings) => set((state) => ({
        aiSettings: { ...state.aiSettings, ...settings }
      })),
    }),
    {
      name: 'flowy-web-storage',
      storage: createJSONStorage(() => localStorage),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        if (typeof document !== 'undefined') {
          if (state.theme === 'dark') {
            document.documentElement.classList.add('dark');
          } else {
            document.documentElement.classList.remove('dark');
          }
        }
        if (!state.expandedIds) {
          state.expandedIds = {};
        }
        if (!state.pages) return;
        let changed = false;
        const newPages = { ...state.pages };
        Object.keys(newPages).forEach((id) => {
          const page = newPages[id];
          if (page.type === 'document' && page.content) {
            const html = ensureHtmlContent(page.content);
            if (html !== page.content) {
              newPages[id] = { ...page, content: html };
              changed = true;
            }
          }
        });
        if (changed) {
          state.pages = newPages;
        }
      },
    }
  )
);
