/* RL Career Quick Games: one file that starts RL Career Hub with the add-on.
 *
 * The scripts beside this source are stored inside the exe. They are written to
 * %LOCALAPPDATA%\RL Career Quick Games and launch.js is run with the Hub's own
 * exe in Node mode, exactly like "Start Quick Games.cmd". Nothing in the Hub's
 * folder is changed and nothing is downloaded.
 */
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

#define TITLE L"RL Career Quick Games"
#define LONG 4096

static const struct { int id; const wchar_t *name; } FILES[] = {
    {101, L"launch.js"}, {102, L"hook.js"}, {103, L"keep.js"},
    {104, L"clock.py"}, {105, L"stop.py"},
};

static int fail(const wchar_t *text) {
    MessageBoxW(NULL, text, TITLE, MB_OK | MB_ICONERROR | MB_SETFOREGROUND);
    return 1;
}

static BOOL exists(const wchar_t *path) {
    DWORD a = GetFileAttributesW(path);
    return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

static BOOL write_resource(int id, const wchar_t *path) {
    HRSRC found = FindResourceW(NULL, MAKEINTRESOURCEW(id), RT_RCDATA);
    if (!found) return FALSE;
    const void *data = LockResource(LoadResource(NULL, found));
    DWORD size = SizeofResource(NULL, found), done = 0;
    HANDLE f = CreateFileW(path, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (f == INVALID_HANDLE_VALUE) return FALSE;
    BOOL ok = WriteFile(f, data, size, &done, NULL) && done == size;
    CloseHandle(f);
    return ok;
}

/* What launch.js said, for the error box. */
static void read_text(const wchar_t *path, wchar_t *out, int max) {
    char raw[2048];
    DWORD got = 0;
    out[0] = 0;
    HANDLE f = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_EXISTING, 0, NULL);
    if (f == INVALID_HANDLE_VALUE) return;
    if (ReadFile(f, raw, sizeof raw - 1, &got, NULL) && got) {
        int n = MultiByteToWideChar(CP_UTF8, 0, raw, (int)got, out, max - 1);
        out[n] = 0;
    }
    CloseHandle(f);
}

int WINAPI wWinMain(HINSTANCE self, HINSTANCE prev, PWSTR args, int show) {
    static wchar_t local[LONG], hub[LONG], dir[LONG], file[LONG], command[LONG * 2], said[2048], box[4096];
    (void)self; (void)prev; (void)args; (void)show;

    /* A second double-click while the first is still starting does nothing. */
    HANDLE once = CreateMutexW(NULL, TRUE, L"Local\\RLCareerQuickGamesLauncher");
    if (once && GetLastError() == ERROR_ALREADY_EXISTS) return 0;

    DWORD n = GetEnvironmentVariableW(L"LOCALAPPDATA", local, LONG);
    if (!n || n > LONG - 200) return fail(L"Windows did not say where your app data folder is.");

    /* Beside this exe first, for people who installed the Hub somewhere else. */
    n = GetModuleFileNameW(NULL, hub, LONG);
    wchar_t *slash = n && n < LONG - 40 ? wcsrchr(hub, L'\\') : NULL;
    if (slash) wcscpy(slash + 1, L"RL Career Hub.exe");
    if (!slash || !exists(hub)) swprintf(hub, LONG, L"%ls\\Programs\\RL Career Hub\\RL Career Hub.exe", local);
    if (!exists(hub))
        return fail(L"RL Career Hub was not found.\n\nInstall it first. If it's in a folder you picked yourself, "
                    L"put this file in that folder, next to RL Career Hub.exe.");

    swprintf(dir, LONG, L"%ls\\RL Career Quick Games", local);
    CreateDirectoryW(dir, NULL);
    for (size_t i = 0; i < sizeof FILES / sizeof *FILES; i++) {
        swprintf(file, LONG, L"%ls\\%ls", dir, FILES[i].name);
        if (!write_resource(FILES[i].id, file)) {
            swprintf(box, 4096, L"Could not save a file Quick Games needs:\n%ls", file);
            return fail(box);
        }
    }

    /* launch.js writes here instead of to a console window. */
    swprintf(file, LONG, L"%ls\\launcher-output.txt", dir);
    SECURITY_ATTRIBUTES inherit = {sizeof inherit, NULL, TRUE};
    HANDLE out = CreateFileW(file, GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, &inherit, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    HANDLE nul = CreateFileW(L"NUL", GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, &inherit, OPEN_EXISTING, 0, NULL);

    STARTUPINFOW si = {0};
    PROCESS_INFORMATION pi = {0};
    si.cb = sizeof si;
    si.dwFlags = STARTF_USESTDHANDLES;
    si.hStdInput = nul;
    si.hStdOutput = si.hStdError = out;
    swprintf(command, LONG * 2, L"\"%ls\" \"%ls\\launch.js\"", hub, dir);
    SetEnvironmentVariableW(L"ELECTRON_RUN_AS_NODE", L"1");
    if (!CreateProcessW(hub, command, NULL, NULL, TRUE, CREATE_NO_WINDOW, NULL, dir, &si, &pi))
        return fail(L"Windows could not start RL Career Hub.");
    /* Let the Hub's own window take the front. */
    AllowSetForegroundWindow(ASFW_ANY);

    DWORD code = 1;
    if (WaitForSingleObject(pi.hProcess, 120000) == WAIT_OBJECT_0) GetExitCodeProcess(pi.hProcess, &code);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    if (out != INVALID_HANDLE_VALUE) CloseHandle(out);
    if (code != 0) {
        read_text(file, said, 2048);
        wchar_t *text = said + wcsspn(said, L" \r\n");
        for (size_t end = wcslen(text); end && wcschr(L" \r\n", text[end - 1]);) text[--end] = 0;
        swprintf(box, 4096, L"%ls", text[0] ? text : L"RL Career Hub did not start with Quick Games.");
        return fail(box);
    }
    return 0;
}
