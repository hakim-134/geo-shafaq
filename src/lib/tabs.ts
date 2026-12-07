export const roomLobbyContext = Symbol('room lobby');
// a room's lobby, open: its code, and its players while this phone is one of them
export type RoomLobby = { code: string; players?: number };
export type SetRoomLobby = (lobby: RoomLobby | null) => void;

export function activeTab(path: string): 'play' | 'friends' | 'learn' | 'profile' | undefined {
	const [root, sub] = path.split('/').slice(1);
	if (!root) return 'play';
	if (root === 'friends' || root === 'room') return 'friends';
	if (root === 'learn' && !sub) return 'learn';
	if (['me', 'settings', 'rating', 'shop', 'games', 'races', 'race'].includes(root))
		return 'profile';
}
