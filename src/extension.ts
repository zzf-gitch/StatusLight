import * as vscode from 'vscode';

/**
 * 🚦 Status Light — VS Code 插件
 *
 * 在状态栏显示 emoji 红绿灯 + 中文状态描述：
 *   🔴 红灯 — 代码有错误
 *   🟡 黄灯 — 正在编辑代码...
 *   🟢 绿灯 — 代码正常
 *
 * 采用定时器防抖架构：用户停止输入 1 秒后自动检查诊断状态。
 */
export function activate(context: vscode.ExtensionContext) {
    // -------- 状态栏项（靠左显示） --------
    const statusBarItem = vscode.window.createStatusBarItem(
        vscode.StatusBarAlignment.Left,
        100
    );
    statusBarItem.name = 'Status Light';
    statusBarItem.tooltip = '🚦 Status Light — 点击刷新';
    statusBarItem.command = 'statusLight.reset';
    context.subscriptions.push(statusBarItem);

    // -------- 变量 --------
    let yellowTimer: ReturnType<typeof setTimeout> | undefined;
    const getYellowTimeout = (): number =>
        vscode.workspace.getConfiguration('statusLight').get<number>('yellowTimeout', 2000);
    const getShowTooltip = (): boolean =>
        vscode.workspace.getConfiguration('statusLight').get<boolean>('showTooltip', true);

    let lastDiagnoseSummary = '';

    // -------- 核心：更新状态栏 --------
    function updateStatusBar(emoji: string, label: string, diagnoseSummary?: string) {
        statusBarItem.text = `${emoji} ${label}`;
        statusBarItem.color = undefined;

        if (diagnoseSummary) {
            lastDiagnoseSummary = diagnoseSummary;
        }

        if (getShowTooltip()) {
            const detail = lastDiagnoseSummary
                ? `\n\n📋 ${lastDiagnoseSummary}`
                : '';
            statusBarItem.tooltip = `🚦 Status Light${detail}`;
        } else {
            statusBarItem.tooltip = '🚦 Status Light — 点击刷新';
        }

        statusBarItem.show();
    }

    // -------- 各状态更新 --------
    function showGreen(detail?: string) {
        updateStatusBar('🟢', '绿灯 代码正常', detail || '代码正常，无错误');
    }

    function showYellow(detail?: string) {
        updateStatusBar('🟡', '黄灯 正在编辑代码...', detail || '正在编辑代码...');
    }

    function showRed(errors: readonly vscode.Diagnostic[]) {
        const lines = errors.slice(0, 8).map(
            d => `  • 行 ${d.range.start.line + 1}: ${d.message}`
        );
        const more = errors.length > 8
            ? `\n  ... 以及另外 ${errors.length - 8} 个错误`
            : '';
        const summary = `发现 ${errors.length} 个错误:\n${lines.join('\n')}${more}`;

        updateStatusBar('🔴', `红灯 ${errors.length}个错误`, summary);
    }

    // -------- 诊断检查 --------
    function checkDiagnosticsAndUpdate() {
        clearYellowTimerIfAny();

        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            showGreen('没有打开的编辑器');
            return;
        }

        const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
        const errors = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Error);
        const warnings = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Warning);

        if (errors.length > 0) {
            showRed(errors);
        } else {
            const note = warnings.length > 0
                ? `代码正常，${warnings.length} 个警告`
                : undefined;
            showGreen(note);
        }
    }

    // -------- 黄灯（防抖）逻辑 --------
    /**
     * 用户输入时变黄灯，同时启动防抖定时器。
     * 每次输入都重置定时器，只有停止输入超过 yellowTimeout 后才执行诊断检查。
     */
    function setYellowLight() {
        clearYellowTimerIfAny();
        showYellow();

        yellowTimer = setTimeout(() => {
            checkDiagnosticsAndUpdate();
        }, getYellowTimeout());
    }

    function clearYellowTimerIfAny() {
        if (yellowTimer !== undefined) {
            clearTimeout(yellowTimer);
            yellowTimer = undefined;
        }
    }

    // ========== 事件订阅 ==========

    // 1. 诊断变化（编译/类型检查完成）
    context.subscriptions.push(
        vscode.languages.onDidChangeDiagnostics(() => {
            // 用户正在编辑时，等黄灯防抖结束再检查
            if (yellowTimer !== undefined) {
                return;
            }
            checkDiagnosticsAndUpdate();
        })
    );

    // 2. 用户输入 → 黄灯 + 防抖定时器
    context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument((e) => {
            if (e.document === vscode.window.activeTextEditor?.document) {
                setYellowLight();
            }
        })
    );

    // 3. 切换编辑器
    context.subscriptions.push(
        vscode.window.onDidChangeActiveTextEditor(() => {
            clearYellowTimerIfAny();
            checkDiagnosticsAndUpdate();
        })
    );

    // 4. 配置变更
    context.subscriptions.push(
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('statusLight')) {
                checkDiagnosticsAndUpdate();
            }
        })
    );

    // ========== 命令 ==========
    context.subscriptions.push(
        vscode.commands.registerCommand('statusLight.reset', () => {
            checkDiagnosticsAndUpdate();
            vscode.window.showInformationMessage('🚦 Status Light 已刷新');
        })
    );

    // ========== 初始化 ==========
    setTimeout(() => {
        checkDiagnosticsAndUpdate();
    }, 500);
}

export function deactivate() {
    // VS Code 自动清理
}
