import { closestCorners, getFirstCollision, KeyboardCode } from '@dnd-kit/core';

import type { DroppableContainer, KeyboardCoordinateGetter } from '@dnd-kit/core';

/**
 * False for a chip scrolled out of view inside its semester box (a box showing "+N more").
 * Its rect lies below (or above) the box, over the next box, so a drop or an arrow key aimed
 * at that next box would land in this one. Containers and unscrolled lists always count.
 */
export function isDroppableVisible(entry: DroppableContainer): boolean {
	if (entry.data.current?.type === 'container') {
		return true;
	}
	const node = entry.node.current;
	const list = node?.parentElement?.closest('ul');
	if (!node || !list || list.scrollHeight <= list.clientHeight) {
		return true;
	}
	const rect = node.getBoundingClientRect();
	const box = list.getBoundingClientRect();
	const middle = rect.top + rect.height / 2;
	return middle >= box.top && middle <= box.bottom;
}

const directions: string[] = [
	KeyboardCode.Down,
	KeyboardCode.Right,
	KeyboardCode.Up,
	KeyboardCode.Left,
];

export const coordinateGetter: KeyboardCoordinateGetter = (
	event,
	{ context: { active, droppableRects, droppableContainers, collisionRect } }
) => {
	if (directions.includes(event.code)) {
		event.preventDefault();

		if (!active || !collisionRect) {
			return;
		}

		const filteredContainers: DroppableContainer[] = [];

		droppableContainers.getEnabled().forEach((entry) => {
			if (!entry || entry.disabled || (entry.id !== active.id && !isDroppableVisible(entry))) {
				return;
			}

			const rect = droppableRects.get(entry.id);

			if (!rect) {
				return;
			}

			const data = entry.data.current;

			if (data) {
				const { type, children } = data;

				if (type === 'container' && children?.length > 0) {
					if (active.data.current.type !== 'container') {
						return;
					}
				}
			}

			switch (event.code) {
				case KeyboardCode.Down:
					if (collisionRect.top < rect.top) {
						filteredContainers.push(entry);
					}
					break;
				case KeyboardCode.Up:
					if (collisionRect.top > rect.top) {
						filteredContainers.push(entry);
					}
					break;
				case KeyboardCode.Left:
					if (collisionRect.left >= rect.left + rect.width) {
						filteredContainers.push(entry);
					}
					break;
				case KeyboardCode.Right:
					if (collisionRect.left + collisionRect.width <= rect.left) {
						filteredContainers.push(entry);
					}
					break;
			}
		});

		const collisions = closestCorners({
			active,
			collisionRect: collisionRect,
			droppableRects,
			droppableContainers: filteredContainers,
			pointerCoordinates: null,
		});
		const closestId = getFirstCollision(collisions, 'id');

		if (closestId !== null) {
			const newDroppable = droppableContainers.get(closestId);
			const newNode = newDroppable.node.current;
			const newRect = newDroppable.rect.current;

			if (newNode && newRect) {
				if (newDroppable.id === 'placeholder') {
					return {
						x: newRect.left + (newRect.width - collisionRect.width) / 2,
						y: newRect.top + (newRect.height - collisionRect.height) / 2,
					};
				}

				if (newDroppable.data.current.type === 'container') {
					return {
						x: newRect.left + 20,
						y: newRect.top + 74,
					};
				}

				return {
					x: newRect.left,
					y: newRect.top,
				};
			}
		}
	}

	return undefined;
};
