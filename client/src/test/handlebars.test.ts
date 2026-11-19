import * as vscode from 'vscode';
import * as assert from 'node:assert';
import { getDocumentUri, activate } from './helper';

suite('Handlebars (.hbs) — MCN intelligence', () => {
    const documentUri = getDocumentUri('test-handlebars.hbs');

    test('.hbs keeps the built-in handlebars language id', async () => {
        await activate(documentUri);
        const document = vscode.workspace.textDocuments.find(
            (d) => d.uri.toString() === documentUri.toString()
        );
        assert.strictEqual(
            document?.languageId,
            'handlebars',
            'Expected .hbs to use VS Code built-in handlebars language, not a custom one'
        );
    });

    test('Provides MCN helper completions inside a {{ }} mustache', async () => {
        await activate(documentUri);

        // Line 1 (0-indexed): `<p>{{  }}</p>` — cursor between the two spaces, inside the mustache.
        const position = new vscode.Position(1, 6);
        const actualCompletionList = (await vscode.commands.executeCommand(
            'vscode.executeCompletionItemProvider',
            documentUri,
            position
        )) as vscode.CompletionList;

        assert.ok(actualCompletionList.items.length > 0, 'Should return completions');

        const labels = new Set(
            actualCompletionList.items.map((item) => {
                const { label } = item;
                return typeof label === 'string' ? label : label.label;
            })
        );
        assert.ok(labels.has('uppercase'), 'Should include the uppercase Handlebars helper');
        assert.ok(
            labels.has('formatCurrency'),
            'Should include the formatCurrency Handlebars helper'
        );
    });

    test('Provides hover for a Handlebars helper', async () => {
        await activate(documentUri);

        // Line 0: `<p>{{uppercase contact.firstName}}</p>` — hover over `uppercase`.
        const position = new vscode.Position(0, 8);
        const hovers = (await vscode.commands.executeCommand(
            'vscode.executeHoverProvider',
            documentUri,
            position
        )) as vscode.Hover[];

        assert.ok(hovers.length > 0, 'Should return a hover for a Handlebars helper');
    });

    test('Completes the Marketing Cloud Next API 68 helpers', async () => {
        await activate(documentUri);

        const actualCompletionList = (await vscode.commands.executeCommand(
            'vscode.executeCompletionItemProvider',
            documentUri,
            new vscode.Position(1, 6)
        )) as vscode.CompletionList;
        const labels = new Set(
            actualCompletionList.items.map((item) => {
                const { label } = item;
                return typeof label === 'string' ? label : label.label;
            })
        );
        for (const helper of [
            'md5',
            'sha256',
            'base64Encode',
            'regExMatch',
            'datePart',
            'buildUrl',
            'encodeURIComponent',
            'isEmailAddress',
        ]) {
            assert.ok(labels.has(helper), `Should include the ${helper} Handlebars helper`);
        }
    });

    test('Provides hover for the new helpers and reports no diagnostics for them', async () => {
        await activate(documentUri);
        const document = vscode.workspace.textDocuments.find(
            (d) => d.uri.toString() === documentUri.toString()
        )!;
        const text = document.getText();

        for (const helper of ['md5', 'regExMatch', 'buildUrl']) {
            const hovers = (await vscode.commands.executeCommand(
                'vscode.executeHoverProvider',
                documentUri,
                document.positionAt(text.indexOf(`{{${helper} `) + 3)
            )) as vscode.Hover[];
            assert.ok(hovers.length > 0, `Should return a hover for ${helper}`);
        }

        // Line 1 holds the deliberately empty mustache used by the completion tests.
        const firstNewLine = document.positionAt(text.indexOf('{{md5 ')).line;
        const onNewHelpers = vscode.languages
            .getDiagnostics(documentUri)
            .filter((diagnostic) => diagnostic.range.start.line >= firstNewLine);
        assert.deepStrictEqual(
            onNewHelpers.map((diagnostic) => diagnostic.message),
            []
        );
    });
});

/**
 * Function completion labels inside an AMPscript block for the current target platform.
 * @returns set of completion labels
 */
async function functionLabels(): Promise<Set<string>> {
    const document = await vscode.workspace.openTextDocument({
        language: 'ampscript',
        content: '%%[ SET @value =  ]%%',
    });
    await vscode.window.showTextDocument(document);
    const completions = await vscode.commands.executeCommand<vscode.CompletionList>(
        'vscode.executeCompletionItemProvider',
        document.uri,
        new vscode.Position(0, 17)
    );
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
    return new Set(
        completions.items.map((item) =>
            typeof item.label === 'string' ? item.label : item.label.label
        )
    );
}

suite('AMPscript completions under Marketing Cloud Next', () => {
    test('Engagement offers every function, Next only the supported ones', async () => {
        const config = vscode.workspace.getConfiguration('sfmcLanguageServer');
        const previousTarget = config.inspect<string>('targetPlatform')?.workspaceValue;
        try {
            await config.update(
                'targetPlatform',
                'engagement',
                vscode.ConfigurationTarget.Workspace
            );
            const engagement = await functionLabels();
            assert.ok(engagement.has('Lookup'));
            assert.ok(engagement.has('InsertDE'), 'Engagement should offer InsertDE');

            await config.update('targetPlatform', 'next', vscode.ConfigurationTarget.Workspace);
            const next = await functionLabels();
            assert.ok(next.has('Lookup'), 'Next should still offer Lookup');
            assert.ok(!next.has('InsertDE'), 'Next should not offer InsertDE');
            assert.ok(next.has('set'), 'Keywords stay available under Next');
        } finally {
            await config.update(
                'targetPlatform',
                previousTarget,
                vscode.ConfigurationTarget.Workspace
            );
        }
    });
});
