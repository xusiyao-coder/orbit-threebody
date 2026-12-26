import AppKit
import WebKit

@MainActor
final class OrbitDesktop: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKDownloadDelegate, WKUIDelegate {
    let base = URL(string: "http://127.0.0.1:4717/")!
    let web = WKWebView(frame: .zero)
    var window: NSWindow!
    var child: Process?
    var connecting = false
    var checkingQuit = false
    let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 1.5
        config.timeoutIntervalForResource = 2
        config.connectionProxyDictionary = ["HTTPEnable":0,"HTTPSEnable":0,"SOCKSEnable":0]
        return URLSession(configuration: config)
    }()
    let status = NSTextField(labelWithString: "正在连接本机协作台…")

    func applicationDidFinishLaunching(_ note: Notification) {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        makeMenu()
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x:0, y:0, width:1440, height:900)
        let w = min(1460,visible.width-52), h = min(944,visible.height-76)
        window = NSWindow(contentRect: NSRect(x:0,y:0,width:w,height:h), styleMask:[.titled,.closable,.miniaturizable,.resizable], backing:.buffered,defer:false)
        window.title = "Orbit · 三体协作"
        window.minSize = NSSize(width:740, height:550)
        window.backgroundColor = NSColor(srgbRed:0.035, green:0.043, blue:0.063, alpha:1)
        window.isReleasedWhenClosed = false
        window.center()
        window.setFrameAutosaveName("OrbitDesktopWindow")
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = window.backgroundColor
        web.allowsBackForwardNavigationGestures = false
        if let host = window.contentView {
            web.frame = host.bounds
            web.autoresizingMask = [.width,.height]
            web.isHidden = true
            status.alignment = .center
            status.textColor = .secondaryLabelColor
            status.font = NSFont.systemFont(ofSize:15,weight:.medium)
            status.frame = NSRect(x:0,y:host.bounds.midY-15,width:host.bounds.width,height:30)
            status.autoresizingMask = [.width,.minYMargin,.maxYMargin]
            host.addSubview(status)
            host.addSubview(web)
        }
        present()
        reconnect()
    }
    func present() {
        window.makeKeyAndOrderFront(nil)
        if window.isMiniaturized { window.deminiaturize(nil) }
        NSApp.activate(ignoringOtherApps:true)
    }
    func applicationShouldHandleReopen(_ sender:NSApplication, hasVisibleWindows flag:Bool) -> Bool {
        present()
        Task {
            if await serverPID() == nil || web.isHidden { reconnect() }
        }
        return true
    }
    private func json(_ endpoint:String) async -> [String:Any]? {
        do {
            let (data,response) = try await session.data(from:base.appendingPathComponent(endpoint))
            guard (response as? HTTPURLResponse)?.statusCode == 200 else {return nil}
            return try JSONSerialization.jsonObject(with:data) as? [String:Any]
        } catch { return nil }
    }
    private func serverPID() async -> Int32? {
        guard let result = await json("api/health"),result["app"] as? String=="Orbit" else {return nil}
        return (result["pid"] as? NSNumber)?.int32Value
    }
    private func startService() throws {
        let fm=FileManager.default
        let root=(Bundle.main.object(forInfoDictionaryKey:"OrbitProject") as? String) ?? ""
        let service = URL(fileURLWithPath:root,isDirectory:true).appendingPathComponent("server.mjs")
        guard !root.isEmpty, fm.isReadableFile(atPath:service.path) else {
            throw failure("无法打开 Orbit 项目。请确认原目录仍在，并允许访问“文稿”文件夹。")
        }
        let paths=[fm.homeDirectoryForCurrentUser.appendingPathComponent(".local/bin").path,"/opt/homebrew/bin","/usr/local/bin","/usr/bin","/bin","/usr/sbin","/sbin"]
        guard let node=paths.map({$0+"/node"}).first(where:{fm.isExecutableFile(atPath:$0)}) else {
            throw failure("未找到 Node.js。请检查本机 Node.js 20 或更新版本。")
        }
        var env=ProcessInfo.processInfo.environment
        env["PATH"]=paths.joined(separator:":")
        env["ORBIT_PORT"]="4717"
        let p=Process()
        p.executableURL=URL(fileURLWithPath:node)
        p.arguments=[service.path]
        p.currentDirectoryURL=service.deletingLastPathComponent()
        p.environment=env
        p.standardInput=FileHandle.nullDevice
        p.standardOutput=FileHandle.nullDevice
        p.standardError=FileHandle.nullDevice
        try p.run()
        child=p
    }
    private func failure(_ message:String)->NSError {
        NSError(domain:"Orbit",code:1,userInfo:[NSLocalizedDescriptionKey:message])
    }
    @objc func reconnect() {
        guard !connecting else {return}
        connecting=true
        status.stringValue="正在连接本机协作台…"
        Task {
            defer { connecting=false }
            do {
                if await serverPID() == nil && child?.isRunning != true {try startService()}
                for _ in 0..<42 {
                    if await serverPID() != nil {
                        web.load(URLRequest(url:base,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:10))
                        return
                    }
                    try await Task.sleep(nanoseconds:150_000_000)
                }
                throw failure("未能连接本机端口 4717。请确认端口未被其他程序占用，并检查项目和 Node.js。")
            } catch { showError(error.localizedDescription) }
        }
    }
    func showError(_ message:String) {
        status.stringValue="连接中断。按 ⌘R 重新连接。"
        guard window.attachedSheet==nil else {return}
        let alert=NSAlert()
        alert.messageText="无法打开三体协作"
        alert.informativeText=message
        alert.addButton(withTitle:"重新连接")
        alert.addButton(withTitle:"取消")
        alert.beginSheetModal(for:window){ [weak self] result in
            if result == .alertFirstButtonReturn { self?.reconnect() }
        }
    }
    // Closing the window leaves tasks alone. Command-Q only stops an idle
    // server launched by this instance, never a separately started service.
    func applicationShouldTerminate(_ sender:NSApplication) -> NSApplication.TerminateReply {
        guard let process=child,process.isRunning else {return .terminateNow}
        guard !checkingQuit else {return .terminateLater}
        checkingQuit=true
        Task {
            defer {checkingQuit=false}
            if let state=await json("api/status"),state["active"] is String || state["starting"] as? Bool == true {
                present()
                let alert=NSAlert()
                alert.messageText="协作任务仍在进行"
                alert.informativeText="关闭窗口可以让任务继续运行。若要退出，请在协作台终止任务或等待任务完成。"
                alert.addButton(withTitle:"返回协作台")
                alert.addButton(withTitle:"隐藏窗口")
                if alert.runModal() == .alertSecondButtonReturn {window.orderOut(nil)}
                sender.reply(toApplicationShouldTerminate:false)
            } else {
                if process.isRunning, await serverPID()==process.processIdentifier {process.terminate()}
                sender.reply(toApplicationShouldTerminate:true)
            }
        }
        return .terminateLater
    }
    // WKWebView on macOS needs a UI delegate to present the upload control.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let origin = frame.securityOrigin
        guard frame.isMainFrame, origin.protocol == base.scheme, origin.host == base.host,
              origin.port == base.port, window.attachedSheet == nil else {
            completionHandler(nil)
            return
        }
        let panel=NSOpenPanel()
        panel.title="添加任务附件"
        panel.prompt="添加"
        panel.canChooseFiles=true
        panel.canChooseDirectories=false
        panel.allowsMultipleSelection=parameters.allowsMultipleSelection
        panel.beginSheetModal(for:window) { result in
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        webView.isHidden=false
        status.isHidden=true
        window.makeFirstResponder(webView)
    }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error) {
        if (error as NSError).code != NSURLErrorCancelled { showError(error.localizedDescription) }
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {reconnect()}
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
        guard let url=action.request.url else {decisionHandler(.cancel);return}
        if action.shouldPerformDownload && url.absoluteString.hasPrefix("blob:"+base.absoluteString) {decisionHandler(.download);return}
        let local=url.scheme==base.scheme && url.host==base.host && url.port==base.port
        decisionHandler(local ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload) { download.delegate=self }
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void) {
        let panel=NSSavePanel()
        panel.nameFieldStringValue=suggestedFilename
        panel.beginSheetModal(for:window){ result in completionHandler(result == .OK ? panel.url:nil) }
    }
    @objc func newTask() {
        present()
        if web.isHidden {reconnect();return}
        web.evaluateJavaScript("if (!document.querySelector('dialog[open]')) document.getElementById('create').click()")
    }
    @objc func browser() { NSWorkspace.shared.open(base) }
    func makeMenu() {
        let bar=NSMenu()
        func menu(_ title:String)->NSMenu {
            let item=NSMenuItem()
            let m=NSMenu(title:title)
            item.submenu=m
            bar.addItem(item)
            return m
        }
        let app=menu("三体协作")
        app.addItem(withTitle:"关于三体协作",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        app.addItem(.separator())
        app.addItem(withTitle:"隐藏三体协作",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        app.addItem(withTitle:"退出三体协作",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let file=menu("文件")
        file.addItem(withTitle:"新建任务",action:#selector(newTask),keyEquivalent:"n").target=self
        file.addItem(withTitle:"重新连接",action:#selector(reconnect),keyEquivalent:"r").target=self
        file.addItem(withTitle:"在浏览器中打开",action:#selector(browser),keyEquivalent:"").target=self
        file.addItem(.separator())
        file.addItem(withTitle:"关闭窗口",action:#selector(NSWindow.performClose(_:)),keyEquivalent:"w")
        let edit=menu("编辑")
        for (title,action,key) in [("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle:title,action:NSSelectorFromString(action),keyEquivalent:key)
        }
        let win=menu("窗口")
        win.addItem(withTitle:"最小化",action:#selector(NSWindow.performMiniaturize(_:)),keyEquivalent:"m")
        win.addItem(withTitle:"缩放",action:#selector(NSWindow.performZoom(_:)),keyEquivalent:"")
        let full=win.addItem(withTitle:"进入全屏",action:#selector(NSWindow.toggleFullScreen(_:)),keyEquivalent:"f")
        full.keyEquivalentModifierMask=[.command,.control]
        NSApp.windowsMenu=win
        NSApp.mainMenu=bar
    }
}
MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = OrbitDesktop()
    app.setActivationPolicy(.regular)
    app.delegate=delegate
    withExtendedLifetime(delegate) {app.run()}
}
