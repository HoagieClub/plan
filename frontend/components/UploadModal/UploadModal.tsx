/* eslint-disable no-undef */
import { useEffect, useState } from 'react';

import { CloudArrowUpIcon } from '@heroicons/react/24/outline';
import { Button as JoyButton } from '@mui/joy';
import { createPortal } from 'react-dom';

import { uploadErrorMessage } from '@/utils/uploadError';

import { LoadingComponent } from '../LoadingComponent';
import { TutorialModal } from '../Modal';

// Changed name
import styles from './UploadModal.module.css';

interface Upload {
	isOpen: boolean;
	onClose: () => void;
	// `message` when some courses could not be matched (otherwise the default success text)
	onSuccess: (message?: string) => Promise<void>;
	onError: (error: string) => void;
}

const Upload: React.FC<Upload> = ({ isOpen, onClose, onSuccess, onError }) => {
	const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
	const [isDragging, setIsDragging] = useState(false);
	const [isLoading, setIsLoading] = useState(false);

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				onClose();
			}
		};

		if (isOpen) {
			document.addEventListener('keydown', handleKeyDown);
		}

		return () => {
			document.removeEventListener('keydown', handleKeyDown);
		};
	}, [isOpen, onClose]);

	const handleSave = async () => {
		if (selectedFiles.length === 0) {
			return;
		}

		setIsLoading(true);

		const formData = new FormData();
		selectedFiles.forEach((file) => {
			formData.append('file', file);
		});

		try {
			const response = await fetch(`/api/hoagie/upload`, {
				method: 'POST',
				body: formData,
			});

			const responseText = await response.text();
			let responseData;
			try {
				responseData = JSON.parse(responseText);
			} catch {
				throw new Error('Invalid response from server');
			}

			if (!response.ok) {
				throw new Error(uploadErrorMessage(responseData));
			}

			setSelectedFiles([]);
			const missing = Array.isArray(responseData?.missing_courses)
				? responseData.missing_courses.length
				: 0;
			await onSuccess(
				missing > 0
					? `Transcript uploaded. ${missing} course${missing === 1 ? '' : 's'} could not be matched.`
					: undefined
			);
		} catch (error) {
			console.error('Upload error:', error);
			onError(error instanceof Error ? error.message : 'Upload failed');
		} finally {
			setIsLoading(false);
		}
	};

	const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		if (event.target.files) {
			setSelectedFiles([...selectedFiles, ...Array.from(event.target.files)]);
		}
	};

	const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
		event.preventDefault();
		event.stopPropagation();
		setIsDragging(false);

		const droppedFiles = event.dataTransfer.files;
		if (droppedFiles && droppedFiles.length > 0) {
			setSelectedFiles([...selectedFiles, ...Array.from(droppedFiles)]);
		}
	};

	const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
		event.preventDefault();
		setIsDragging(true);
	};

	const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
		event.preventDefault();
		setIsDragging(false);
	};

	const removeFile = (fileName: string) => {
		setSelectedFiles(selectedFiles.filter((file) => file.name !== fileName));
	};

	const modalContent = (
		<TutorialModal label='Upload unofficial transcript' onClose={onClose}>
			<div className={styles.modal}>
				<div className={styles.header}>Upload Unofficial Transcript</div>

				<div className={styles.content}>
					<div
						className={`${styles.dropZone} ${isDragging ? styles.dragging : ''}`}
						onDrop={handleDrop}
						onDragOver={handleDragOver}
						onDragLeave={handleDragLeave}
					>
						<div className={styles.dropText}>
							<div style={{ display: 'flex', justifyContent: 'center' }}>
								<CloudArrowUpIcon className={styles.uploadIcon} />
							</div>
							<p>Drag and drop your unofficial transcript PDF here</p>
							<span>or</span>
						</div>
						<label className={styles.fileInput}>
							<input
								type='file'
								onChange={handleFileChange}
								accept='.pdf'
								multiple={false}
								// The dialog focuses this without scrolling, and the input is 1px: show the whole
								// button with its focus ring when the drop zone scrolls on a short window
								onFocus={(event) =>
									event.currentTarget.parentElement?.scrollIntoView({ block: 'nearest' })
								}
							/>
							Browse Files
						</label>
					</div>

					{selectedFiles.length > 0 && (
						<div className={styles.fileList}>
							{selectedFiles.map((file, index) => (
								<div key={index} className={styles.fileItem}>
									<span className={styles.fileName}>{file.name}</span>
									{isLoading && <div className={styles.spinner} />}
									<button
										className={styles.removeButton}
										onClick={() => removeFile(file.name)}
										aria-label='Remove file'
									>
										×
									</button>
								</div>
							))}
						</div>
					)}
				</div>

				<div className={styles.footer}>
					{isLoading ? (
						<LoadingComponent />
					) : (
						<>
							<JoyButton
								variant='solid'
								onClick={handleSave}
								disabled={isLoading || selectedFiles.length === 0}
								sx={{ mr: 1, bgcolor: '#0d99ff' }}
							>
								Upload
							</JoyButton>
							<JoyButton variant='soft' color='neutral' onClick={onClose} disabled={isLoading}>
								Cancel
							</JoyButton>
						</>
					)}
				</div>
			</div>
		</TutorialModal>
	);

	return isOpen ? createPortal(modalContent, document.body) : null;
};

export default Upload;
