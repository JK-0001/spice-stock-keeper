import { app, autoUpdater, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { updateElectronApp } from 'update-electron-app';
// Handle Squirrel install/update/uninstall lifecycle events. When the Squirrel
// installer runs the app with --squirrel-install / --squirrel-updated /
// --squirrel-uninstall / --squirrel-obsolete, this call creates or removes
// the Start Menu and Desktop shortcuts and then quits the app so Squirrel
// can finish. Without this, no shortcuts get created on install.
// MUST run before any other app logic.
// eslint-disable-next-line @typescript-eslint/no-var-requires
if (require('electron-squirrel-startup')) {
    app.quit();
}
import { initDatabase } from './database/migrations';
import { closeDatabase } from './database/db';
import * as handlers from './database/handlers';
import { createBackup, createManualBackup, checkAndCreateBackupOnStartup, startPeriodicBackup, stopPeriodicBackup, createBackupOnClose, importDatabase, } from './database/backup';
let updateState = {
    status: app.isPackaged ? 'idle' : 'dev',
    version: null,
    error: null,
};
if (app.isPackaged) {
    autoUpdater.on('checking-for-update', () => {
        updateState = { ...updateState, status: 'checking', error: null };
    });
    autoUpdater.on('update-available', () => {
        updateState = { ...updateState, status: 'available', error: null };
    });
    autoUpdater.on('update-not-available', () => {
        updateState = { status: 'not-available', version: null, error: null };
    });
    autoUpdater.on('update-downloaded', (_e, _notes, releaseName) => {
        updateState = { status: 'downloaded', version: releaseName ?? null, error: null };
    });
    autoUpdater.on('error', (err) => {
        updateState = {
            status: 'error',
            version: null,
            error: err?.message ?? String(err),
        };
    });
}
// Auto-update from GitHub Releases via update.electronjs.org (free service).
// Only runs in packaged builds; a no-op in `npm run start` dev mode.
// Requires the app to be installed via the Squirrel Setup.exe (not portable zip).
if (app.isPackaged) {
    try {
        updateElectronApp({ updateInterval: '1 hour' });
    }
    catch (err) {
        console.error('Auto-updater failed to start:', err);
    }
}
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// On some Windows machines the Electron sandbox kills the child (renderer/GPU)
// processes on launch — they exit with code -1073741515 (STATUS_DLL_NOT_FOUND)
// and the window never appears. Disabling the sandbox makes the packaged app
// launch reliably across client machines. This is a local, offline, single-user
// desktop app, so the reduced sandbox isolation is an acceptable trade-off.
app.commandLine.appendSwitch('no-sandbox');
// Force software rendering so the app does not depend on the client machine's
// GPU drivers (avoids GPU-process crashes on varied hardware).
app.disableHardwareAcceleration();
let mainWindow = null;
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        title: 'SpiceIn',
        show: false, // Don't show until ready
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    // Show window when ready to prevent white flash
    mainWindow.once('ready-to-show', () => {
        console.log('Window ready to show');
        mainWindow?.show();
        mainWindow?.focus();
    });
    // In development, load from Vite dev server
    if (process.env.VITE_DEV_SERVER_URL) {
        console.log('Loading from dev server:', process.env.VITE_DEV_SERVER_URL);
        mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
        mainWindow.webContents.openDevTools();
    }
    else {
        // In production, load from built files
        // When packaged, __dirname is inside app.asar/dist-electron
        const indexPath = app.isPackaged
            ? path.join(process.resourcesPath, 'app.asar', 'dist', 'index.html')
            : path.join(__dirname, '../dist/index.html');
        console.log('Loading index from:', indexPath);
        // For HashRouter to work in Electron, we need to use loadURL with file:// protocol
        // and append #/ to trigger the hash routing
        const url = require('url').format({
            protocol: 'file',
            pathname: indexPath,
            slashes: true,
            hash: '/'
        });
        console.log('Loading URL:', url);
        mainWindow.loadURL(url);
    }
    // Log any errors
    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
        console.error('Failed to load:', errorCode, errorDescription);
    });
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}
// Initialize database and register IPC handlers
app.on('ready', () => {
    console.log('Electron app ready');
    // Initialize database
    initDatabase();
    // Create the main window
    createWindow();
    // Register all IPC handlers for database operations
    // Cold Storage handlers
    ipcMain.handle('db:getColdStorages', () => {
        return handlers.getColdStorages();
    });
    ipcMain.handle('db:addColdStorage', (_, data) => {
        return handlers.addColdStorage(data);
    });
    // Inventory handlers
    ipcMain.handle('db:getInventoryList', (_, filters) => {
        return handlers.getInventoryList(filters);
    });
    ipcMain.handle('db:getInventoryItem', (_, id) => {
        return handlers.getInventoryItem(id);
    });
    ipcMain.handle('db:addInventory', (_, data) => {
        return handlers.addInventory(data);
    });
    ipcMain.handle('db:updateInventory', (_, id, data) => {
        return handlers.updateInventory(id, data);
    });
    ipcMain.handle('db:deleteInventory', (_, id) => {
        return handlers.deleteInventory(id);
    });
    // Outgoing handlers
    ipcMain.handle('db:getOutgoingForInventory', (_, inventoryId) => {
        return handlers.getOutgoingForInventory(inventoryId);
    });
    ipcMain.handle('db:addOutgoing', (_, data) => {
        return handlers.addOutgoing(data);
    });
    ipcMain.handle('db:updateOutgoing', (_, id, data) => {
        return handlers.updateOutgoing(id, data);
    });
    ipcMain.handle('db:deleteOutgoing', (_, id) => {
        return handlers.deleteOutgoing(id);
    });
    // Dashboard handlers
    ipcMain.handle('db:getDashboardStats', () => {
        return handlers.getDashboardStats();
    });
    // Sale Order handlers
    ipcMain.handle('db:getSaleOrders', () => handlers.getSaleOrders());
    ipcMain.handle('db:getSaleOrder', (_, id) => handlers.getSaleOrder(id));
    ipcMain.handle('db:addSaleOrder', (_, data) => handlers.addSaleOrder(data));
    ipcMain.handle('db:updateSaleOrder', (_, id, data) => handlers.updateSaleOrder(id, data));
    ipcMain.handle('db:deleteSaleOrder', (_, id) => handlers.deleteSaleOrder(id));
    // Builty handlers
    ipcMain.handle('db:getBuiltyList', () => handlers.getBuiltyList());
    ipcMain.handle('db:getBuilty', (_, id) => handlers.getBuilty(id));
    ipcMain.handle('db:addBuilty', (_, data) => handlers.addBuilty(data));
    ipcMain.handle('db:updateBuilty', (_, id, data) => handlers.updateBuilty(id, data));
    ipcMain.handle('db:deleteBuilty', (_, id) => handlers.deleteBuilty(id));
    // Autocomplete suggestion handlers
    ipcMain.handle('db:getPartySuggestions', () => handlers.getPartySuggestions());
    ipcMain.handle('db:getItemNameSuggestions', () => handlers.getItemNameSuggestions());
    ipcMain.handle('db:getMarkaSuggestions', () => handlers.getMarkaSuggestions());
    // Excel master-list import handlers
    ipcMain.handle('db:importItemsMaster', (_, names) => handlers.importItemsMaster(names));
    ipcMain.handle('db:importPartiesMaster', (_, names) => handlers.importPartiesMaster(names));
    // Items Master CRUD
    ipcMain.handle('db:getItemsMaster', () => handlers.getItemsMaster());
    ipcMain.handle('db:getItemByName', (_, name) => handlers.getItemByName(name));
    ipcMain.handle('db:addItemMaster', (_, data) => handlers.addItemMaster(data));
    ipcMain.handle('db:updateItemMaster', (_, id, data) => handlers.updateItemMaster(id, data));
    ipcMain.handle('db:deleteItemMaster', (_, id) => handlers.deleteItemMaster(id));
    // Parties Master CRUD
    ipcMain.handle('db:getPartiesMaster', () => handlers.getPartiesMaster());
    ipcMain.handle('db:addPartyMaster', (_, data) => handlers.addPartyMaster(data));
    ipcMain.handle('db:updatePartyMaster', (_, id, data) => handlers.updatePartyMaster(id, data));
    ipcMain.handle('db:deletePartyMaster', (_, id) => handlers.deletePartyMaster(id));
    // App info + manual update check
    ipcMain.handle('app:getVersion', () => app.getVersion());
    ipcMain.handle('update:getState', () => updateState);
    ipcMain.handle('update:check', () => {
        return new Promise((resolve) => {
            if (!app.isPackaged) {
                resolve({ status: 'dev', version: null, error: null });
                return;
            }
            // Already downloaded earlier in this session? Just reflect that.
            if (updateState.status === 'downloaded') {
                resolve(updateState);
                return;
            }
            let settled = false;
            const settle = (state) => {
                if (settled)
                    return;
                settled = true;
                cleanup();
                clearTimeout(timeout);
                resolve(state);
            };
            const onNotAvail = () => settle({ status: 'not-available', version: null, error: null });
            const onDownloaded = (_e, _notes, releaseName) => settle({ status: 'downloaded', version: releaseName ?? null, error: null });
            const onError = (err) => settle({
                status: 'error',
                version: null,
                error: err?.message ?? String(err),
            });
            const cleanup = () => {
                autoUpdater.removeListener('update-not-available', onNotAvail);
                autoUpdater.removeListener('update-downloaded', onDownloaded);
                autoUpdater.removeListener('error', onError);
            };
            autoUpdater.once('update-not-available', onNotAvail);
            autoUpdater.once('update-downloaded', onDownloaded);
            autoUpdater.once('error', onError);
            // The Squirrel updater has no download-progress event, so we cap the
            // manual-check wait at 2 min. If a download is still in flight it
            // will finish in the background and `updateState` will reflect it.
            const timeout = setTimeout(() => {
                settle(updateState);
            }, 120000);
            try {
                autoUpdater.checkForUpdates();
            }
            catch (err) {
                settle({
                    status: 'error',
                    version: null,
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        });
    });
    ipcMain.handle('update:restartAndInstall', () => {
        if (!app.isPackaged) {
            return { ok: false, message: 'Updates only install in a packaged build.' };
        }
        if (updateState.status !== 'downloaded') {
            return { ok: false, message: 'No update is ready to install.' };
        }
        autoUpdater.quitAndInstall();
        return { ok: true, message: 'Restarting…' };
    });
    // Backup handlers
    ipcMain.handle('backup:create', () => {
        return createBackup();
    });
    ipcMain.handle('backup:createManual', async () => {
        return await createManualBackup();
    });
    ipcMain.handle('backup:importDatabase', async () => {
        return await importDatabase();
    });
    // Print PDF handler (used by the Inventory report export).
    //
    //   printPDF(dataUrl) → opens a preview window with Chromium's PDF viewer;
    //       the user prints manually. Sale Order and Builty no longer use this;
    //       they print HTML through print:html below, because printing a PDF
    //       through the embedded viewer comes out blank.
    ipcMain.handle('print:pdf', (_, dataUrl, options) => {
        const copies = Math.max(1, Math.floor(options?.copies ?? 1));
        const autoPrint = !!options?.autoPrint;
        return new Promise((resolve) => {
            const printWindow = new BrowserWindow({
                show: !autoPrint,
                width: 900,
                height: 700,
                title: 'SpiceIn - Print Preview',
                modal: !autoPrint,
                parent: autoPrint ? undefined : mainWindow ?? undefined,
                resizable: true,
                webPreferences: {
                    // Chromium's built-in PDF viewer (PDFium) is gated behind this
                    // flag and is OFF by default. Without it a `data:application/pdf`
                    // URL never renders, so webContents.print() prints a blank page —
                    // which is why Sale Order / Builty printing produced nothing.
                    plugins: true,
                },
            });
            printWindow.loadURL(dataUrl);
            if (autoPrint) {
                // Wait for the PDF to render inside Chromium's PDF plugin, then
                // trigger the OS print dialog with the requested copies.
                printWindow.webContents.once('did-finish-load', () => {
                    setTimeout(() => {
                        printWindow.webContents.print({ copies, silent: false }, (success, failureReason) => {
                            resolve({
                                success,
                                message: success ? 'Printed' : failureReason || 'Print cancelled',
                            });
                            if (!printWindow.isDestroyed())
                                printWindow.close();
                        });
                    }, 400);
                });
                // Safety net: if the window gets closed without print firing,
                // still resolve so the renderer promise never dangles.
                printWindow.on('closed', () => {
                    resolve({ success: true, message: 'Preview closed' });
                });
            }
            else {
                printWindow.on('closed', () => {
                    resolve({ success: true, message: 'Preview closed' });
                });
            }
        });
    });
    // Print an HTML document (Sale Order / Builty bills).
    //
    // We render the bill to a real multi-page PDF with printToPDF, then send that
    // PDF to the printer with SumatraPDF. Earlier we called webContents.print()
    // on the HTML directly, but from a hidden window that only ever sent the
    // first page to the printer, so a long bill got cut off. printToPDF
    // paginates correctly, and SumatraPDF prints every page.
    //
    // The renderer bakes the 2 copies into the HTML, so one print pass makes both.
    // We print silently to a real default printer so the operator just clicks
    // once. If there is no real default printer (or anything fails), we fall back
    // to the Windows print dialog so printing still works.
    ipcMain.handle('print:html', (_, html) => {
        return new Promise((resolve) => {
            let settled = false;
            const done = (r) => {
                if (!settled) {
                    settled = true;
                    resolve(r);
                }
            };
            // SumatraPDF ships beside the app (extraResource) in production, and comes
            // from node_modules in development.
            const SUMATRA_EXE = 'SumatraPDF-3.4.6-32.exe';
            const sumatraPath = app.isPackaged
                ? path.join(process.resourcesPath, SUMATRA_EXE)
                : path.join(app.getAppPath(), 'node_modules', 'pdf-to-printer', 'dist', SUMATRA_EXE);
            const removeLater = (file) => setTimeout(() => {
                try {
                    fs.unlinkSync(file);
                }
                catch {
                    /* already gone */
                }
            }, 20000);
            const printWindow = new BrowserWindow({ show: false });
            // Fallback path: hand the loaded page to the Windows print dialog.
            const printViaDialog = () => {
                printWindow.webContents.print({ silent: false, printBackground: true, copies: 1 }, (success, failureReason) => {
                    done({
                        success,
                        message: success ? 'Printed' : failureReason || 'Print cancelled',
                    });
                    if (!printWindow.isDestroyed())
                        printWindow.close();
                });
            };
            printWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
            printWindow.webContents.once('did-finish-load', async () => {
                // Find a real default printer; skip virtual ones (Print to PDF, XPS...).
                let printerName;
                try {
                    const printers = await printWindow.webContents.getPrintersAsync();
                    const def = printers.find((p) => p.isDefault) ||
                        (printers.length === 1 ? printers[0] : undefined);
                    const virtual = /print to pdf|xps|onenote|fax|document writer/i;
                    if (def && !virtual.test(def.name))
                        printerName = def.name;
                }
                catch {
                    printerName = undefined;
                }
                if (!printerName) {
                    // No usable default printer: let the operator pick one in the dialog.
                    printViaDialog();
                    return;
                }
                try {
                    // The client prints bills on A5 sheets (A4 cut across the middle) fed
                    // landscape, so the PDF is laid out A5 landscape and SumatraPDF is told
                    // to print A5, landscape.
                    const pdf = await printWindow.webContents.printToPDF({
                        printBackground: true,
                        pageSize: 'A5',
                        landscape: true,
                    });
                    const tmpFile = path.join(app.getPath('temp'), `spicein-bill-${Date.now()}.pdf`);
                    fs.writeFileSync(tmpFile, pdf);
                    // eslint-disable-next-line @typescript-eslint/no-var-requires
                    const { print: printPdf } = require('pdf-to-printer');
                    try {
                        await printPdf(tmpFile, {
                            printer: printerName,
                            paperSize: 'A5',
                            orientation: 'landscape',
                            sumatraPdfPath: sumatraPath,
                        });
                        done({ success: true, message: 'Printed' });
                        if (!printWindow.isDestroyed())
                            printWindow.close();
                    }
                    catch {
                        // PDF printing failed: fall back to the dialog so printing still works.
                        printViaDialog();
                    }
                    finally {
                        removeLater(tmpFile);
                    }
                }
                catch {
                    // printToPDF failed: fall back to the dialog.
                    printViaDialog();
                }
            });
            // If the window closes before printing resolves, don't leave the promise hanging.
            printWindow.on('closed', () => done({ success: true, message: 'closed' }));
        });
    });
    // Hybrid backup system:
    // 1. Check and create backup on startup if last backup is > 24 hours old
    console.log('Checking for startup backup...');
    checkAndCreateBackupOnStartup();
    // 2. Start periodic backups every 6 hours while app is running
    startPeriodicBackup();
});
app.on('window-all-closed', () => {
    // 3. Create backup on app close
    createBackupOnClose();
    // Stop periodic backups
    stopPeriodicBackup();
    closeDatabase();
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
app.on('activate', () => {
    if (mainWindow === null) {
        createWindow();
    }
});
// Clean up on app quit
app.on('before-quit', () => {
    console.log('App quitting, creating final backup...');
    // Create final backup before quit
    createBackupOnClose();
    // Stop periodic backups
    stopPeriodicBackup();
    closeDatabase();
});
