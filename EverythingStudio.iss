; MetaNova - Inno Setup Installer Script
#define MyAppName "MetaNova"
#define MyAppVersion "1.0.35"
#define MyAppPublisher "MetaNova"
#define MyAppExeName "MetaNova.exe"

[Setup]
AppId={{E7A3C1D4-8B52-4F19-A6E0-4D2C9F8B1A77}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=D:\EverythingStudio\dist
OutputBaseFilename=MetaNova-Setup
SetupIconFile=D:\EverythingStudio\App\extreme_studio_v7.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=yes

[Languages]
Name: "turkish"; MessagesFile: "compiler:Languages\Turkish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; Masaustu kabugu (WebView2 + WinForms)
Source: "D:\EverythingStudio\App\publish\MetaNova.exe"; DestDir: "{app}"; Flags: ignoreversion
; Python backend & kopruler
Source: "D:\EverythingStudio\server.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_tools.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_bridge.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_collab.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_governance.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_runtime.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_memory_rag.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_protocols.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_sandbox.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_perf.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_trace.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_security.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\studio_plugins.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\plugins\*"; DestDir: "{app}\plugins"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "D:\EverythingStudio\peer_mesh.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\updater.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\VERSION"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\bin\dumbpipe.exe"; DestDir: "{app}\bin"; Flags: ignoreversion
Source: "D:\EverythingStudio\acp_bridge.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\paths.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\sync_trello.py"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\blender_autostart.py"; DestDir: "{app}"; Flags: ignoreversion
; Arayuz & dokumantasyon
Source: "D:\EverythingStudio\index.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\manifest.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\css\*"; DestDir: "{app}\css"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "D:\EverythingStudio\js\*"; DestDir: "{app}\js"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "D:\EverythingStudio\DESIGN.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\README.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\EverythingStudio\extreme_logo.png"; DestDir: "{app}"; Flags: ignoreversion
; Plush maskot gorselleri
Source: "D:\EverythingStudio\plush\*"; DestDir: "{app}\plush"; Flags: ignoreversion recursesubdirs createallsubdirs
; Uygulama simgesi
Source: "D:\EverythingStudio\App\extreme_studio_v7.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\extreme_studio_v7.ico"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\extreme_studio_v7.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall
