import { useState } from 'react';

import { Modal } from '@/components/Modal';
import { UserSettings } from '@/components/UserSettings';
import useUserSlice from '@/store/userSlice';

/**
 * Opens the settings modal and manages its state.
 *
 * @returns An object containing a function to open the modal and the modal itself.
 */
export function useSettingsModal() {
	const [isModalOpen, setIsModalOpen] = useState(false);
	const userProfile = useUserSlice((state) => state.profile);

	const openSettingsModal = () => setIsModalOpen(true);
	// Opened from the Account menu, which is gone by now: focus goes back to the Account
	// button, not the page body
	const closeSettingsModal = () => {
		setIsModalOpen(false);
		requestAnimationFrame(() =>
			document.querySelector<HTMLElement>('button[aria-label="Account"]')?.focus()
		);
	};

	const settingsModal = isModalOpen ? (
		<Modal label='Settings'>
			<UserSettings
				profile={userProfile}
				onClose={closeSettingsModal}
				onSave={(newProfileData) => {
					// Update the Zustand store with new profile data
					useUserSlice.setState((state) => ({
						profile: { ...state.profile, ...newProfileData },
					}));

					// Close the modal
					closeSettingsModal();
				}}
			/>
		</Modal>
	) : null;

	return { openSettingsModal, settingsModal };
}
