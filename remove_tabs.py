import os

files_to_remove = [
    r"E:\Documents\c2-platform\frontend\src\modules\pids\tabs\DevicesTab.tsx",
    r"E:\Documents\c2-platform\frontend\src\modules\pids\tabs\AlarmsTab.tsx",
    r"E:\Documents\c2-platform\frontend\src\modules\pids\tabs\HistoryTab.tsx",
    r"E:\Documents\c2-platform\frontend\src\modules\pids\tabs\TopologyTab.tsx",
    r"E:\Documents\c2-platform\frontend\src\modules\pids\tabs\SettingsTab.tsx",
    r"E:\Documents\c2-platform\frontend\src\modules\pids\components\TabBar.tsx"
]

for f in files_to_remove:
    try:
        if os.path.exists(f):
            os.remove(f)
            print(f"Removed {f}")
    except Exception as e:
        print(f"Failed to remove {f}: {e}")
