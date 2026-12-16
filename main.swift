import Cocoa
import WebKit
import Carbon
import SQLite3

final class FeedRedirectGuard: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
final class MiniPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}
final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate {
    var main: NSWindow!
    var panel: MiniPanel!
    var web: WKWebView!
    var status: NSStatusItem!
    var db: OpaquePointer?
    var dataDir: URL!
    var canWrite = false
    var hotKey: EventHotKeyRef?
    var hotHandler: EventHandlerRef?
    var popup = NSPopUpButton(frame: .zero, pullsDown: false)
    var clock = NSTextField(labelWithString: "00:00:00")
    var action = NSButton(title: "开始", target: nil, action: nil)
    var stopButton = NSButton(title: "结束", target: nil, action: nil)
    var compactButton = NSButton(title: "−", target: nil, action: nil)
    var miniRoot: NSView!
    var noteBox = NSComboBox(frame:.zero)
    var taskScroll = NSScrollView(frame:.zero)
    var taskClocks: [String:NSTextField] = [:]
    var tasks: [[String:Any]] = []
    var noteHistory: [String:[String]] = [:]
    var lastNotes: [String:String] = [:]
    var countLabel = NSTextField(labelWithString: "0 个活动")
    let miniWidth: CGFloat = 390
    let miniRow: CGFloat = 47
    var compact = false
    var current: [String: Any]?
    var activities: [[String: String]] = []
    var elapsed: Double = 0
    var syncedAt = Date()
    var ticking: Timer?
    var reminderHours: Double = 4
    var terminating = false
    var initialLoaded = false
    let prefs = UserDefaults.standard
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)
        setupMenu(); setupMain(); setupMini(); setupStatus(); installHotKey()
        do { try openDB() } catch { canWrite = false; alert("数据库无法打开", "\(error.localizedDescription)\n原有文件不会被覆盖。") }
        if let url = Bundle.main.url(forResource: "index", withExtension: "html") { web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent()) }
        showMain()
        ticking = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.updateClock() }
    }
    func setupMenu() {
        let bar=NSMenu(), appItem=NSMenuItem(); bar.addItem(appItem); let m=NSMenu(); appItem.submenu=m
        m.addItem(withTitle:"关于时仓",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        m.addItem(.separator()); m.addItem(withTitle:"隐藏时仓",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        m.addItem(withTitle:"退出时仓",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let editItem=NSMenuItem();bar.addItem(editItem);let edit=NSMenu(title:"编辑");editItem.submenu=edit
        edit.addItem(withTitle:"撤销",action:Selector(("undo:")),keyEquivalent:"z");edit.addItem(withTitle:"剪切",action:#selector(NSText.cut(_:)),keyEquivalent:"x");edit.addItem(withTitle:"复制",action:#selector(NSText.copy(_:)),keyEquivalent:"c");edit.addItem(withTitle:"粘贴",action:#selector(NSText.paste(_:)),keyEquivalent:"v");edit.addItem(withTitle:"全选",action:#selector(NSText.selectAll(_:)),keyEquivalent:"a");NSApp.mainMenu=bar
    }
    func setupMain() {
        let config=WKWebViewConfiguration();config.userContentController.add(self,name:"timecapital")
        web=WKWebView(frame:.zero,configuration:config);web.uiDelegate=self;web.navigationDelegate=self
        main=NSWindow(contentRect:NSRect(x:0,y:0,width:1050,height:720),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        main.title="时仓 · Time Capital";main.contentView=web;main.minSize=NSSize(width:600,height:420);main.isReleasedWhenClosed=false;main.delegate=self;main.center();main.setFrameAutosaveName("TimeCapitalMain")
    }
    func setupMini() {
        let screen=NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1000,height:700)
        panel=MiniPanel(contentRect:NSRect(x:screen.maxX-miniWidth-20,y:screen.minY+20,width:miniWidth,height:70),styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        panel.isReleasedWhenClosed=false;panel.hasShadow=false;panel.isFloatingPanel=true;panel.level = .floating;panel.hidesOnDeactivate=false;panel.isMovableByWindowBackground=true;panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary];panel.backgroundColor=NSColor(white:0.93,alpha:1);panel.appearance=NSAppearance(named:.aqua)
        miniRoot=NSView();panel.contentView=miniRoot
        popup.font=NSFont.systemFont(ofSize:11);popup.bezelStyle = .inline;popup.target=self;popup.action=#selector(activityChanged)
        noteBox.font=NSFont.systemFont(ofSize:11);noteBox.placeholderString="备注（选填）";noteBox.completes=true;noteBox.isEditable=true;noteBox.numberOfVisibleItems=8
        clock.font=NSFont.monospacedDigitSystemFont(ofSize:12,weight:.medium);clock.textColor=NSColor(white:0.27,alpha:1);clock.alignment = .right
        countLabel.font=NSFont.systemFont(ofSize:11);countLabel.textColor=NSColor(white:0.38,alpha:1)
        action.target=self;action.action=#selector(timerAction);stopButton.target=self;stopButton.action=#selector(finish);compactButton.target=self;compactButton.action=#selector(toggleCompact)
        action.title="开始";stopButton.title="结束主线";compactButton.title="−"
        for b in [action,stopButton,compactButton] { b.bezelStyle = .inline;b.font=NSFont.systemFont(ofSize:11) }
        for v in [popup,noteBox,clock,countLabel,action,compactButton,taskScroll] as [NSView] {miniRoot.addSubview(v)}
        taskScroll.hasVerticalScroller=true;taskScroll.autohidesScrollers=true;taskScroll.drawsBackground=false;taskScroll.borderType = .noBorder
        if let saved=prefs.string(forKey:"miniOrigin") {let p=NSPointFromString(saved);if NSScreen.screens.contains(where:{$0.visibleFrame.contains(p)}){panel.setFrameOrigin(p)}}
        panel.delegate=self;action.isEnabled=false;layoutMini()
    }
    func layoutMini(){
        let f=panel.frame, w:CGFloat=compact ? 168:miniWidth, listHeight:CGFloat=min(CGFloat(tasks.count),5)*miniRow, hh:CGFloat=compact ? 30:70+listHeight
        var origin=NSPoint(x:f.maxX-w,y:f.maxY-hh)
        if let screen=panel.screen?.visibleFrame ?? NSScreen.main?.visibleFrame {origin.x=max(screen.minX,min(origin.x,screen.maxX-w));origin.y=max(screen.minY,min(origin.y,screen.maxY-hh))}
        panel.setFrame(NSRect(origin:origin,size:NSSize(width:w,height:hh)),display:true)
        for v in [popup,noteBox,action,taskScroll] as [NSView] {v.isHidden=compact}
        compactButton.title=compact ? "+":"−";compactButton.frame=NSRect(x:w-25,y:hh-26,width:22,height:22)
        countLabel.frame=NSRect(x:7,y:hh-24,width:compact ? 65:120,height:18)
        clock.frame=NSRect(x:compact ? 68:w-150,y:hh-24,width:compact ? 76:120,height:18)
        if !compact {popup.frame=NSRect(x:5,y:hh-60,width:100,height:25);noteBox.frame=NSRect(x:110,y:hh-60,width:210,height:25);action.frame=NSRect(x:325,y:hh-60,width:60,height:25);taskScroll.frame=NSRect(x:0,y:0,width:w,height:listHeight);taskScroll.isHidden=tasks.isEmpty}
    }
    func taskButton(_ title:String,_ selector:Selector,_ key:String,_ rect:NSRect)->NSButton{let b=NSButton(title:title,target:self,action:selector);b.identifier=NSUserInterfaceItemIdentifier(key);b.bezelStyle = .inline;b.font=NSFont.systemFont(ofSize:10);b.frame=rect;return b}
    func rebuildTasks(){
        let oldY=taskScroll.contentView.bounds.origin.y
        let doc=NSView(frame:NSRect(x:0,y:0,width:miniWidth-14,height:CGFloat(tasks.count)*miniRow));taskClocks.removeAll()
        for (i,t) in tasks.enumerated(){guard let key=t["id"] as? String else{continue};let y=CGFloat(tasks.count-1-i)*miniRow
            let label=NSTextField(labelWithString:t["name"] as? String ?? "");label.font=NSFont.systemFont(ofSize:11,weight:.medium);label.lineBreakMode = .byTruncatingTail;label.frame=NSRect(x:8,y:y+24,width:118,height:17);doc.addSubview(label)
            let timer=NSTextField(labelWithString:"00:00:00");timer.font=NSFont.monospacedDigitSystemFont(ofSize:11,weight:.regular);timer.frame=NSRect(x:129,y:y+24,width:78,height:17);doc.addSubview(timer);taskClocks[key]=timer
            let role=t["role"] as? String ?? "main";let roleName=role=="main" ? "主线":(role=="parallel" ? "并行":(role=="background_light" ? "轻后台":"纯挂机"))
            let noteText=t["note"] as? String ?? "";let note=taskButton(noteText.isEmpty ? "备注（选填）":noteText,#selector(editTaskNote(_:)),key,NSRect(x:7,y:y+2,width:173,height:20));note.alignment = .left;note.toolTip=noteText.isEmpty ? "编辑备注":noteText;doc.addSubview(note)
            let participation = (t["attentionShare"] as? NSNumber)?.doubleValue
            let participationTitle = role == "background" ? "注意力0%" : (participation.map { String(format:"注意力%.0f%%",$0) } ?? "注意力")
            doc.addSubview(taskButton(participationTitle,#selector(participationTask(_:)),key,NSRect(x:182,y:y+1,width:74,height:20)))
            doc.addSubview(taskButton("修正",#selector(correctTask(_:)),key,NSRect(x:260,y:y+1,width:48,height:20)))
            doc.addSubview(taskButton("作废",#selector(discardTask(_:)),key,NSRect(x:312,y:y+1,width:48,height:20)))
            doc.addSubview(taskButton(roleName,#selector(roleTask(_:)),key,NSRect(x:209,y:y+21,width:47,height:23)))
            doc.addSubview(taskButton((t["running"] as? Bool ?? false) ? "暂停":"继续",#selector(pauseTask(_:)),key,NSRect(x:260,y:y+21,width:48,height:23)))
            doc.addSubview(taskButton("结束",#selector(stopTask(_:)),key,NSRect(x:312,y:y+21,width:48,height:23)))
            let line=NSBox(frame:NSRect(x:6,y:y,width:miniWidth-27,height:1));line.boxType = .separator;doc.addSubview(line)
        }
        taskScroll.documentView=doc;layoutMini();let maxY=max(0,doc.frame.height-taskScroll.contentView.bounds.height);taskScroll.contentView.scroll(to:NSPoint(x:0,y:min(maxY,oldY)));taskScroll.reflectScrolledClipView(taskScroll.contentView);updateClock()
    }
    func refreshNotes(prefill: Bool) {
        let draft = noteBox.stringValue
        noteBox.removeAllItems()
        if let key = popup.selectedItem?.representedObject as? String {
            noteBox.addItems(withObjectValues: noteHistory[key] ?? [])
            noteBox.stringValue = prefill ? (lastNotes[key] ?? "") : draft
        } else { noteBox.stringValue = "" }
    }
    @objc func activityChanged(){refreshNotes(prefill: true)}
    @objc func pauseTask(_ sender:NSButton){if let key=sender.identifier?.rawValue{call("tcAction",["pause",key])}}
    @objc func discardTask(_ sender:NSButton){if let key=sender.identifier?.rawValue{call("tcAction",["discard",key])}}
    @objc func correctTask(_ sender:NSButton){if let key=sender.identifier?.rawValue{showMain();call("tcAction",["correct",key])}}
    @objc func participationTask(_ sender:NSButton){if let key=sender.identifier?.rawValue{showMain();call("tcAction",["participation",key])}}
    @objc func stopTask(_ sender:NSButton){if let key=sender.identifier?.rawValue{call("tcAction",["stop",key])}}
    @objc func roleTask(_ sender:NSButton){guard let key=sender.identifier?.rawValue else{return};let menu=NSMenu();let current=tasks.first(where:{$0["id"] as? String==key})?["role"] as? String;for (role,title) in [("main","主线"),("parallel","并行"),("background_light","后台轻参与"),("background","后台纯挂机")] {let item=NSMenuItem(title:title,action:#selector(selectTaskRole(_:)),keyEquivalent:"");item.target=self;item.representedObject=[key,role];item.state=current==role ? .on:.off;menu.addItem(item)};menu.popUp(positioning:nil,at:NSPoint(x:0,y:sender.bounds.height),in:sender)}
    @objc func selectTaskRole(_ sender:NSMenuItem){if let args=sender.representedObject as? [String],args.count==2{call("tcAction",["role",args[0],args[1]])}}
    @objc func editTaskNote(_ sender:NSButton){guard let key=sender.identifier?.rawValue,let t=tasks.first(where:{$0["id"] as? String==key})else{return};let a=NSAlert();a.messageText="备注（选填）";let input=NSTextField(frame:NSRect(x:0,y:0,width:290,height:25));input.stringValue=t["note"] as? String ?? "";a.accessoryView=input;a.addButton(withTitle:"保存");a.addButton(withTitle:"取消");a.window.initialFirstResponder=input;if a.runModal() == .alertFirstButtonReturn{call("tcAction",["note",key,input.stringValue])}}
    func setupStatus() {
        status=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength);status.button?.title="时";status.button?.toolTip="时仓 · 时间资产管理器"
        let m=NSMenu();for (title,sel) in [("打开资产总览",#selector(showMain)),("显示 / 隐藏微型计时器",#selector(toggleMini)),("收起 / 展开计时器",#selector(toggleCompact)),("结束主线计时",#selector(finish))] {let item=NSMenuItem(title:title,action:sel,keyEquivalent:"");item.target=self;m.addItem(item)};m.addItem(.separator());m.addItem(withTitle:"退出时仓",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q");status.menu=m
    }
    @objc func showMain(){NSApp.activate(ignoringOtherApps:true);main.makeKeyAndOrderFront(nil)}
    @objc func toggleMini(){if panel.isVisible{panel.orderOut(nil)}else{panel.orderFrontRegardless()}}
    @objc func toggleCompact(){compact.toggle();layoutMini();panel.orderFrontRegardless()}
    @objc func timerAction(){guard initialLoaded,let i=popup.selectedItem?.representedObject as? String else{return};let note=noteBox.stringValue;call("tcAction",["start",i,note])}
    func mainTask()->[String:Any]?{tasks.first(where:{$0["role"] as? String=="main"}) ?? tasks.first}
    @objc func finish(){if let key=mainTask()?["id"] as? String{call("tcAction",["stop",key])}}
    func formatted(_ t:[String:Any]?)->String{let running=t?["running"] as? Bool ?? false;let base=(t?["elapsed"] as? NSNumber)?.doubleValue ?? 0;let ms=base+(running ? max(0,Date().timeIntervalSince(syncedAt)*1000):0);let seconds=Int(max(0,ms/1000));return String(format:"%02d:%02d:%02d",seconds/3600,(seconds/60)%60,seconds%60)}
    func updateClock(){clock.stringValue=formatted(mainTask());countLabel.stringValue="\(tasks.filter{$0["running"] as? Bool == true}.count)/\(tasks.count) 个活动";for t in tasks {if let key=t["id"] as? String{taskClocks[key]?.stringValue=formatted(t);let running=t["running"] as? Bool ?? false;let ms=((t["elapsed"] as? NSNumber)?.doubleValue ?? 0)+(running ? max(0,Date().timeIntervalSince(syncedAt)*1000):0);let warn=running && reminderHours>0 && ms>=reminderHours*3600000;taskClocks[key]?.textColor=warn ? .systemOrange : .labelColor;taskClocks[key]?.toolTip=warn ? "计时较长，请确认是否仍在进行" : nil}};status.button?.title=tasks.isEmpty ? "时":"时 \(tasks.count)"}
    func receiveState(_ d:[String:Any]){let firstLoad = !initialLoaded;initialLoaded=true;let old=popup.selectedItem?.representedObject as? String;let draft=noteBox.stringValue;activities=d["activities"] as? [[String:String]] ?? [];tasks=d["timers"] as? [[String:Any]] ?? [];noteHistory=d["notes"] as? [String:[String]] ?? [:];lastNotes=d["lastNotes"] as? [String:String] ?? [:];reminderHours=(d["reminderHours"] as? NSNumber)?.doubleValue ?? 4;syncedAt=Date();popup.removeAllItems();for a in activities {guard let i=a["id"],let n=a["name"] else{continue};popup.addItem(withTitle:n);popup.itemArray.last?.representedObject=i};if let i=old,let item=popup.itemArray.first(where:{($0.representedObject as? String)==i}){popup.select(item)};noteBox.stringValue=draft;refreshNotes(prefill: firstLoad || old != (popup.selectedItem?.representedObject as? String));action.isEnabled = !activities.isEmpty;rebuildTasks()}
    func installHotKey(){var spec=EventTypeSpec(eventClass:OSType(kEventClassKeyboard),eventKind:UInt32(kEventHotKeyPressed));let result=InstallEventHandler(GetApplicationEventTarget(),{_,_,ctx in guard let ctx=ctx else{return OSStatus(eventNotHandledErr)};let owner=Unmanaged<App>.fromOpaque(ctx).takeUnretainedValue();DispatchQueue.main.async{owner.toggleMini()};return noErr},1,&spec,Unmanaged.passUnretained(self).toOpaque(),&hotHandler);if result==noErr{let key=EventHotKeyID(signature:0x54434150,id:1);if RegisterEventHotKey(UInt32(kVK_ANSI_T),UInt32(controlKey | optionKey),key,GetApplicationEventTarget(),0,&hotKey) != noErr{status.button?.toolTip="快捷键冲突，请通过菜单栏调出"}}}
    func dbError()->NSError{NSError(domain:"TimeCapital.SQLite",code:1,userInfo:[NSLocalizedDescriptionKey:db.map{String(cString:sqlite3_errmsg($0))} ?? "无法打开数据库"])}
    func sql(_ s:String)throws{guard sqlite3_exec(db,s,nil,nil,nil)==SQLITE_OK else{throw dbError()}}
    func openDB() throws {
        dataDir=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/TimeCapital",isDirectory:true);try FileManager.default.createDirectory(at:dataDir,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700]);let path=dataDir.appendingPathComponent("timecapital.sqlite3").path
        guard sqlite3_open_v2(path,&db,SQLITE_OPEN_READWRITE|SQLITE_OPEN_CREATE|SQLITE_OPEN_FULLMUTEX,nil)==SQLITE_OK else{throw dbError()};try sql("PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL);");canWrite=true
    }
    func readState() throws -> String? {var stmt:OpaquePointer?;guard sqlite3_prepare_v2(db,"SELECT json FROM state WHERE id=1",-1,&stmt,nil)==SQLITE_OK else{throw dbError()};defer{sqlite3_finalize(stmt)};let result=sqlite3_step(stmt);if result==SQLITE_DONE{return nil};guard result==SQLITE_ROW,let p=sqlite3_column_text(stmt,0) else{throw dbError()};return String(cString:p)}
    func writeState(_ s:String)throws {guard canWrite,let data=s.data(using:.utf8),let obj=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any],obj["version"] as? Int==1 else{throw dbError()};if let old=try readState(){let dir=dataDir.appendingPathComponent("Backups",isDirectory:true);try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true);let df=DateFormatter();df.dateFormat="yyyy-MM-dd";let url=dir.appendingPathComponent(df.string(from:Date())+".json");if !FileManager.default.fileExists(atPath:url.path){try Data(old.utf8).write(to:url,options:.atomic)}};var stmt:OpaquePointer?;guard sqlite3_prepare_v2(db,"INSERT INTO state(id,json) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json",-1,&stmt,nil)==SQLITE_OK else{throw dbError()};defer{sqlite3_finalize(stmt)};let transient=unsafeBitCast(-1,to:sqlite3_destructor_type.self);guard sqlite3_bind_text(stmt,1,s,-1,transient)==SQLITE_OK,sqlite3_step(stmt)==SQLITE_DONE else{throw dbError()}}
    func call(_ f:String,_ args:[Any]){guard let data=try? JSONSerialization.data(withJSONObject:args),let string=String(data:data,encoding:.utf8)else{return};web.evaluateJavaScript("window.\(f)(...\(string))",completionHandler:nil)}
    func alert(_ title:String,_ msg:String){let a=NSAlert();a.messageText=title;a.informativeText=msg;a.runModal()}
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage){guard message.frameInfo.isMainFrame,let d=message.body as? [String:Any],let type=d["type"] as? String else{return};switch type{case "load":do{guard canWrite else{throw dbError()};let old=try readState();call("tcLoad",[old as Any? ?? NSNull()])}catch{canWrite=false;call("tcLoad",["invalid"]);alert("读取数据失败",error.localizedDescription)}
    case "save":if let s=d["json"] as? String{do{try writeState(s);call("tcSaved",[])}catch{call("tcError",["保存失败：\(error.localizedDescription)。请立即导出 JSON。"]);status.button?.toolTip="数据保存失败，请导出备份"}}
    case "tcWindows":launchSets(d)
    case "lifeOpen":
        guard let raw=d["url"] as? String, let u=URL(string:raw),
              let scheme=u.scheme?.lowercased(), ["https","http"].contains(scheme),
              u.host != nil, u.user==nil, u.password==nil else { return }
        if !NSWorkspace.shared.open(u){call("tcError",["无法打开该链接"])}
    case "lifeFeed":lifeFeed(d)
    case "cloudHTTP":cloudHTTP(d)
    case "state":receiveState(d)
    case "mini":panel.orderFrontRegardless()
    case "export":guard let name=d["name"] as? String,let b64=d["base64"] as? String,let data=Data(base64Encoded:b64)else{return};let p=NSSavePanel();p.nameFieldStringValue=name;p.canCreateDirectories=true;p.beginSheetModal(for:main){r in if r == .OK,let url=p.url{do{try data.write(to:url,options:.atomic);self.call("tcError",["已导出 "+url.lastPathComponent])}catch{self.alert("导出失败",error.localizedDescription)}}}
    default:break}}
    // Fetch only public feeds. No Supabase token, cookies or private app data.
    // The script is constant. URL strings travel as Apple event parameters, never as executable source.
    func launchSets(_ message:[String:Any]) {
        guard let groups=message["windows"] as? [[String:Any]], !groups.isEmpty else {call("tcLaunchDone",["集合为空"]);return}
        guard NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome") != nil else {
            call("tcLaunchDone",["未安装 Google Chrome，可在集合详情逐条访问。"]);return
        }
        let payload=NSAppleEventDescriptor.list()
        for (index,group) in groups.enumerated(){
            guard let urls=group["urls"] as? [String], let selected=group["active"] as? Int, selected>0, selected<=urls.count else {call("tcLaunchDone",["请检查集合中的默认页"]);return}
            let pages=NSAppleEventDescriptor.list()
            for (i,raw) in urls.enumerated(){
                guard let u=URL(string:raw), let scheme=u.scheme?.lowercased(), ["https","http"].contains(scheme),
                      u.host != nil, u.user==nil, u.password==nil else {call("tcLaunchDone",["集合中含无效网址，未打开"]);return}
                pages.insert(NSAppleEventDescriptor(string:u.absoluteString),at:i+1)
            }
            let pair=NSAppleEventDescriptor.list()
            pair.insert(pages,at:1)
            pair.insert(NSAppleEventDescriptor(int32:Int32(selected)),at:2)
            payload.insert(pair,at:index+1)
        }
        let source="""
        on launchsets(groupsList)
            set countDone to 0
            tell application id "com.google.Chrome"
                repeat with groupRef in groupsList
                    set pagesList to item 1 of groupRef
                    set chosen to item 2 of groupRef
                    set targetWindow to make new window
                    set URL of active tab of targetWindow to (item 1 of pagesList)
                    if (count of pagesList) > 1 then
                        repeat with pageNumber from 2 to (count of pagesList)
                            set pageAddress to item pageNumber of pagesList
                            make new tab at end of tabs of targetWindow with properties {URL:pageAddress}
                        end repeat
                    end if
                    set active tab index of targetWindow to chosen
                    set countDone to countDone + 1
                end repeat
                activate
            end tell
            return countDone
        end launchsets
        """
        guard let script=NSAppleScript(source:source) else {call("tcLaunchDone",["Chrome 自动化初始化失败"]);return}
        let event=NSAppleEventDescriptor(eventClass:AEEventClass(0x61736372),eventID:AEEventID(0x70736272),targetDescriptor:nil,returnID:AEReturnID(kAutoGenerateReturnID),transactionID:AETransactionID(kAnyTransactionID))
        event.setParam(NSAppleEventDescriptor(string:"launchsets"),forKeyword:AEKeyword(0x736e616d))
        let params=NSAppleEventDescriptor.list()
        params.insert(payload,at:1)
        event.setParam(params,forKeyword:AEKeyword(keyDirectObject))
        var problem:NSDictionary?
        let result=script.executeAppleEvent(event,error:&problem)
        if let err=problem {
            let code=(err["NSAppleScriptErrorNumber"] as? NSNumber)?.intValue ?? 0
            call("tcLaunchDone",[code == -1743 ? "请在系统设置 → 隐私与安全性 → 自动化中允许时仓控制 Chrome" : "打开未完成（代码 \(code)），请检查已打开的窗口后再试"])
        } else {
            call("tcLaunchDone",["已打开 \(result.int32Value) 个 Chrome 窗口"])
        }
    }
    func lifeFeed(_ d:[String:Any]) {
        guard let key=d["key"] as? String else {return}
        guard let raw=d["url"] as? String, raw.utf8.count<3000,
              let url=URL(string:raw), url.scheme=="https", let host=url.host,
              url.port==nil, url.user==nil, url.password==nil,
              let path=URLComponents(url:url,resolvingAgainstBaseURL:false)?.percentEncodedPath,
              ((host=="store-site-backend-static.ak.epicgames.com" && path=="/freeGamesPromotions") ||
               (host=="store.steampowered.com" && ["/api/featuredcategories/","/api/appdetails"].contains(path)) ||
               (host=="www.gamerpower.com" && path=="/api/giveaways") ||
               (host=="www.bing.com" && path=="/news/search"))
        else {call("tcLifeReply",[key,400,""]);return}
        let config=URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies=false
        config.httpCookieStorage=nil
        config.urlCredentialStorage=nil
        config.timeoutIntervalForRequest=12
        config.timeoutIntervalForResource=15
        let session=URLSession(configuration:config,delegate:FeedRedirectGuard(),delegateQueue:nil)
        session.dataTask(with:url){data,response,_ in
            let code=(response as? HTTPURLResponse)?.statusCode ?? 0
            let body=data.flatMap{ $0.count<=3000000 ? String(data:$0,encoding:.utf8) : nil }
            DispatchQueue.main.async {self.call("tcLifeReply",[key,body==nil ? 502 : code,body ?? ""])}
            session.finishTasksAndInvalidate()
        }.resume()
    }
    func cloudHTTP(_ d:[String:Any]) {
        guard let key=d["key"] as? String, let raw=d["url"] as? String, let url=URL(string:raw), url.scheme=="https", let host=url.host, host.range(of:"^[a-z0-9]+\\.supabase\\.co$",options:.regularExpression) != nil, url.port==nil, url.user==nil, url.password==nil, let method=d["method"] as? String, ["GET","POST"].contains(method), ["/auth/v1/token","/rest/v1/tc_state","/rest/v1/rpc/tc_commit"].contains(url.path) else { if let key=d["key"] as? String {call("tcCloudResponse",[key,400,"{}"])};return }
        var req=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:15);req.httpMethod=method
        if let headers=d["headers"] as? [String:String] {for (k,v) in headers where ["apikey","Authorization","Content-Type"].contains(k){req.setValue(v,forHTTPHeaderField:k)}}
        if method=="POST",let body=d["body"] as? String {req.httpBody=Data(body.utf8)}
        let config=URLSessionConfiguration.ephemeral;config.httpShouldSetCookies=false
        let session=URLSession(configuration:config)
        session.dataTask(with:req){data,response,error in
            let code=(response as? HTTPURLResponse)?.statusCode ?? 0
            let body=data.flatMap{String(data:$0,encoding:.utf8)} ?? "{}"
            DispatchQueue.main.async{self.call("tcCloudResponse",[key,code,body])}
            session.finishTasksAndInvalidate()
        }.resume()
    }
    func webView(_ webView:WKWebView,decidePolicyFor navigationAction:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){if navigationAction.request.url?.isFileURL==true{decisionHandler(.allow)}else{decisionHandler(.cancel)}}
    func webView(_ webView:WKWebView,runJavaScriptAlertPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping()->Void){alert("时仓",message);completionHandler()}
    func webView(_ webView:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void){let a=NSAlert();a.messageText=message;a.addButton(withTitle:"确认");a.addButton(withTitle:"取消");completionHandler(a.runModal() == .alertFirstButtonReturn)}
    func webView(_ webView:WKWebView,runJavaScriptTextInputPanelWithPrompt prompt:String,defaultText:String?,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(String?)->Void){let a=NSAlert();a.messageText=prompt;let input=NSTextField(frame:NSRect(x:0,y:0,width:280,height:25));input.stringValue=defaultText ?? "";a.accessoryView=input;a.addButton(withTitle:"确认");a.addButton(withTitle:"取消");completionHandler(a.runModal() == .alertFirstButtonReturn ? input.stringValue:nil)}
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping([URL]?)->Void){let p=NSOpenPanel();p.canChooseFiles=true;p.canChooseDirectories=false;p.allowsMultipleSelection=false;p.allowedFileTypes=["json"];p.beginSheetModal(for:main){r in completionHandler(r == .OK ? p.urls:nil)}}
    func windowDidMove(_ notification:Notification){if let w=notification.object as? NSWindow,w===panel{prefs.set(NSStringFromPoint(panel.frame.origin),forKey:"miniOrigin")}}
    func windowShouldClose(_ sender:NSWindow)->Bool{sender.orderOut(nil);return false}
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool)->Bool{showMain();return true}
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool{false}
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply {
        guard initialLoaded, canWrite, !terminating else{return .terminateNow}
        terminating=true
        web.evaluateJavaScript("window.tcSnapshot ? window.tcSnapshot() : null") { value,error in
            if let json=value as? String {do{try self.writeState(json)}catch{self.alert("保存失败", "请先导出 JSON 备份再退出。\n"+error.localizedDescription);self.terminating=false;sender.reply(toApplicationShouldTerminate:false);return}}
            sender.reply(toApplicationShouldTerminate:true)
        };return .terminateLater
    }
    func applicationDidBecomeActive(_ notification: Notification){call("tcRefreshCloud",[])}
    func applicationWillTerminate(_ notification:Notification){if let h=hotKey{UnregisterEventHotKey(h)};if let h=hotHandler{RemoveEventHandler(h)};ticking?.invalidate();if let d=db{sqlite3_close(d)}}
}
let app=NSApplication.shared
let delegate=App();app.delegate=delegate;app.run()
