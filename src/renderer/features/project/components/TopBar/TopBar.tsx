import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Download,
  FilePlus2,
  FolderOpen,
  ImagePlus,
  Info,
  LayoutGrid,
  Moon,
  Puzzle,
  Redo2,
  Save,
  Sun,
  Undo2,
  XCircle,
} from "lucide-react";
import { SAMPLE_ARTWORKS } from "@renderer/data/defaultProject";
import { useProjectStore } from "@stores/useProjectStore";
import { useWorkspaceStore } from "@stores/useWorkspaceStore";
import { platformBridge } from "@shared/lib/platformBridge";
import { Button } from "@shared/components/Button/Button";
import styles from "./TopBar.module.css";

type OpenMenu = "file" | "help" | null;

export const TopBar: React.FC = () => {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const menuBarRef = useRef<HTMLDivElement>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);

  const project = useProjectStore((s) => s.project);
  const pastCount = useProjectStore((s) => s.past.length);
  const futureCount = useProjectStore((s) => s.future.length);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const createNewProject = useProjectStore((s) => s.createNewProject);
  const closeActiveProject = useProjectStore((s) => s.closeActiveProject);
  const selectSample = useProjectStore((s) => s.selectSample);
  const importImageFromDataUrl = useProjectStore((s) => s.importImageFromDataUrl);
  const importProjectJson = useProjectStore((s) => s.importProjectJson);

  const theme = useWorkspaceStore((s) => s.theme);
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme);
  const setShowPluginsModal = useWorkspaceStore((s) => s.setShowPluginsModal);
  const setShowArchitectureModal = useWorkspaceStore((s) => s.setShowArchitectureModal);
  const setShowAboutModal = useWorkspaceStore((s) => s.setShowAboutModal);
  const setShowExportModal = useWorkspaceStore((s) => s.setShowExportModal);
  const resetWorkspaceLayout = useWorkspaceStore((s) => s.resetWorkspaceLayout);
  const notify = useWorkspaceStore((s) => s.notify);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuBarRef.current && !menuBarRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
      } else if (e.key === "F1") {
        e.preventDefault();
        setOpenMenu(null);
        setShowAboutModal(true);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setOpenMenu(null);
        void createNewProject();
      }
    };
    window.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [createNewProject, setShowAboutModal]);

  if (!project) return null;

  const handleImportImageClick = async () => {
    const nativeRes = await platformBridge.importImageFromNativeDialog();
    if (nativeRes) {
      await importImageFromDataUrl(nativeRes.fileName.replace(/\.[^.]+$/, ""), nativeRes.dataUrl);
      return;
    }
    imageInputRef.current?.click();
  };

  const handleOpenProjectClick = async () => {
    const nativeRes = await platformBridge.openProjectFromNativeDialog();
    if (nativeRes) {
      try {
        await importProjectJson(nativeRes.content);
      } catch {
        notify("Invalid .vforge file");
      }
      return;
    }
    projectInputRef.current?.click();
  };

  const handleSaveProject = async () => {
    const fileName = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.vforge`;
    const msg = await platformBridge.saveProject(fileName, JSON.stringify(project, null, 2));
    notify(msg);
  };

  return (
    <header className={styles.header}>
      <div className={styles.brandZone}>
        <span className={styles.wordmark}>VectorForge</span>

        <div ref={menuBarRef} className={styles.menuBar} role="menubar" aria-label="Application Menu">
          <div className={styles.menuWrapper}>
            <button
              type="button"
              role="menuitem"
              aria-haspopup="true"
              aria-expanded={openMenu === "file"}
              onClick={() => setOpenMenu((cur) => (cur === "file" ? null : "file"))}
              onMouseEnter={() => {
                if (openMenu) setOpenMenu("file");
              }}
              className={`${styles.menuTrigger} ${openMenu === "file" ? styles.menuTriggerOpen : ""}`}
            >
              File
            </button>
            {openMenu === "file" && (
              <div className={styles.menuDropdown} role="menu" aria-label="File menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    void createNewProject();
                  }}
                >
                  <span className={styles.menuItemLeft}>
                    <FilePlus2 className={styles.menuItemIcon} />
                    <span>New</span>
                  </span>
                  <span className={styles.menuShortcut}>Ctrl+N</span>
                </button>
                <div className={styles.menuDivider} role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    void closeActiveProject();
                  }}
                >
                  <span className={styles.menuItemLeft}>
                    <XCircle className={styles.menuItemIcon} />
                    <span>Close</span>
                  </span>
                  <span className={styles.menuShortcut}>Ctrl+W</span>
                </button>
              </div>
            )}
          </div>

          <div className={styles.menuWrapper}>
            <button
              type="button"
              role="menuitem"
              aria-haspopup="true"
              aria-expanded={openMenu === "help"}
              onClick={() => setOpenMenu((cur) => (cur === "help" ? null : "help"))}
              onMouseEnter={() => {
                if (openMenu) setOpenMenu("help");
              }}
              className={`${styles.menuTrigger} ${openMenu === "help" ? styles.menuTriggerOpen : ""}`}
            >
              Help
            </button>
            {openMenu === "help" && (
              <div className={styles.menuDropdown} role="menu" aria-label="Help menu">
                <button
                  type="button"
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => {
                    setOpenMenu(null);
                    setShowAboutModal(true);
                  }}
                >
                  <span className={styles.menuItemLeft}>
                    <Info className={styles.menuItemIcon} />
                    <span>About</span>
                  </span>
                  <span className={styles.menuShortcut}>F1</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <span className={styles.sep} aria-hidden="true">/</span>
        <span className={styles.projectTitle}>{project.name}</span>
      </div>

      <nav className={styles.navZone}>
        <div className={styles.sampleGroup}>
          <label htmlFor="vf-sample-select" className={styles.sampleLabel}>
            Sample:
          </label>
          <select
            id="vf-sample-select"
            defaultValue="knight-castle"
            onChange={(e) => {
              if (e.target.value) void selectSample(e.target.value);
            }}
            className={styles.select}
          >
            {SAMPLE_ARTWORKS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => void undo()}
          disabled={pastCount === 0}
          className={styles.navBtn}
          title="Undo (Ctrl+Z)"
        >
          <Undo2 className={styles.navIcon} />
        </button>

        <button
          type="button"
          onClick={() => void redo()}
          disabled={futureCount === 0}
          className={styles.navBtn}
          title="Redo (Ctrl+Shift+Z)"
        >
          <Redo2 className={styles.navIcon} />
        </button>

        <button type="button" onClick={() => void handleImportImageClick()} className={styles.navBtn}>
          <ImagePlus className={styles.navIcon} />
          <span>Import Image</span>
        </button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className={styles.hiddenInput}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              void importImageFromDataUrl(file.name.replace(/\.[^.]+$/, ""), String(reader.result || ""));
            };
            reader.readAsDataURL(file);
            e.target.value = "";
          }}
        />

        <button type="button" onClick={() => void handleOpenProjectClick()} className={styles.navBtn}>
          <FolderOpen className={styles.navIcon} />
          <span>Open .vforge</span>
        </button>
        <input
          ref={projectInputRef}
          type="file"
          accept=".vforge,.json"
          className={styles.hiddenInput}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              void importProjectJson(String(reader.result || "")).catch(() =>
                notify("Failed to parse .vforge file")
              );
            };
            reader.readAsText(file);
            e.target.value = "";
          }}
        />

        <button type="button" onClick={() => void handleSaveProject()} className={styles.navBtn}>
          <Save className={styles.navIcon} />
          <span>Save .vforge</span>
        </button>

        <button type="button" onClick={() => setShowPluginsModal(true)} className={styles.navBtn}>
          <Puzzle className={styles.navIcon} />
          <span>Plugins</span>
        </button>

        <button type="button" onClick={() => setShowArchitectureModal(true)} className={styles.navBtn}>
          <BookOpen className={styles.navIcon} />
          <span>Architecture</span>
        </button>

        <button
          type="button"
          onClick={resetWorkspaceLayout}
          className={styles.navBtn}
          title="Dock all panels and reset workspace sizes"
        >
          <LayoutGrid className={styles.navIcon} />
          <span>Reset Layout</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className={styles.navBtn}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          {theme === "dark" ? <Sun className={styles.navIcon} /> : <Moon className={styles.navIcon} />}
          <span>{theme === "dark" ? "Light" : "Dark"}</span>
        </button>
      </nav>

      <div className={styles.actionZone}>
        <Button variant="primary" size="md" onClick={() => setShowExportModal(true)}>
          <Download size={14} />
          <span>Export Image</span>
        </Button>
      </div>
    </header>
  );
};
