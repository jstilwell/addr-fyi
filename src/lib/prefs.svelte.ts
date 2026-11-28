// Visitor preferences, remembered in this browser only. `motion: null` means
// "follow the OS reduced-motion setting" until the visitor flips the switch.
const KEY = 'addr.fyi:prefs';

export const prefs = $state<{ hotkeys: boolean; motion: boolean | null }>({
	hotkeys: true,
	motion: null
});

/** Restore saved preferences; anything malformed is ignored. */
export function loadPrefs() {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		if (typeof saved.hotkeys === 'boolean') prefs.hotkeys = saved.hotkeys;
		if (typeof saved.motion === 'boolean') prefs.motion = saved.motion;
	} catch {
		// Storage blocked or corrupt: keep the defaults.
	}
}

export function savePrefs() {
	try {
		localStorage.setItem(KEY, JSON.stringify(prefs));
	} catch {
		// Storage blocked: the choice still holds for this visit.
	}
}
