// 桌面首屏 3D 立体总图的类型化封装。
// 底层来自 ./architecture/diorama.js（YHMX，MIT），这一层负责取景、拖拽手感、
// 分层间距、近观变焦与彻底销毁，让 Svelte 组件只管状态和按钮。

// @ts-expect-error  vendored JS（已 @ts-nocheck）
import { createDiorama } from './architecture/diorama.js';
// @ts-expect-error  vendored JS（已 @ts-nocheck）
import { composition, detailFrame, spread } from './architecture/camera.js';
// @ts-expect-error  vendored JS（已 @ts-nocheck）
import { limit, nearestAngle, resist } from './kinetics.js';
// @ts-expect-error  vendored JS（已 @ts-nocheck）
import { printMap, isolines, resolution } from './altitude.js';

export type DioramaMode = 'white' | 'ink';

export interface StageCallbacks {
	/** 当前站点首帧画完（每次切换站点 / 分层都会重新回调一次） */
	onFirstFrame?: (site: number, cut: boolean) => void;
	/** 每帧回报：方位角（弧度）、当前缩放倍率 */
	onFrame?: (angle: number, zoom: number) => void;
	/** 层间距改变（拖动竖向分层或点按钮复位时同步滑块） */
	onGapChange?: (gap: number) => void;
	/** 变焦倍率改变（1 = 全景，>1 = 近观放大） */
	onZoomChange?: (power: number) => void;
	/** WebGL2 不可用或上下文丢失 */
	onLost?: () => void;
}

export interface DioramaStage {
	readonly supported: boolean;
	setSite(site: number, direction?: number): void;
	setMode(mode: DioramaMode): void;
	setCut(cut: boolean): void;
	/** 层间距：0（合拢）到 MAX_GAP（完全展开） */
	setGap(gap: number, held?: boolean): void;
	/** 相对当前角度微调（键盘用） */
	nudgeRotation(dx: number, dy: number): void;
	/** 开始一次指针拖拽（记录锚点；放大时平移，否则旋转，分层时横转竖距） */
	beginDrag(clientX: number, clientY: number): void;
	dragTo(clientX: number, clientY: number): void;
	/** 松手时的惯性速度（tx/ty 每秒变化量） */
	dragEnd(vx: number, vy: number, fromRelease: boolean): void;
	/** 回正：旋转、变焦与层间距一起平滑复位 */
	resetView(): void;
	/** 近观 / 全景切换 */
	toggleDetail(): void;
	/** 以倍率缩放（按钮 + / - 或 Shift+滚轮） */
	zoomBy(factor: number): void;
	/** Shift+滚轮以指针为中心缩放 */
	zoomAt(deltaY: number, deltaMode: number, clientX: number, clientY: number): void;
	setReducedMotion(reduced: boolean): void;
	setParallax(px: number, py: number): void;
	setActive(active: boolean): void;
	refreshSize(): void;
	destroy(): void;
}

export const MAX_GAP = 2.048;
export { spread, printMap, isolines, resolution };

const softBound = (v: number, lo: number, hi: number) =>
	v < lo ? lo + resist(v - lo, 0.167) : v > hi ? hi + resist(v - hi, 0.167) : v;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function createStage(
	canvas: HTMLCanvasElement,
	host: HTMLElement,
	callbacks: StageCallbacks = {},
	initial: { site?: number; mode?: DioramaMode; cut?: boolean; reduced?: boolean } = {}
): DioramaStage {
	let engine: ReturnType<typeof createDiorama>;
	let destroyed = false;
	let site = limit(Math.round(initial.site ?? 0), 0, 2);
	let trace = initial.mode === 'ink';
	let cut = !!initial.cut;
	let gap = spread as number;
	let reduced = !!initial.reduced;
	let active = false;
	let width = 0;
	let height = 0;
	let dpr = 1;
	let epoch = 0;
	let reportedEpoch = -1;
	let view: Record<string, number | boolean> = {};
	let lens = { power: 1, x: 0, y: 0 };
	let tx = 0;
	let ty = 0;
	let px = 0;
	let py = 0;
	let dragAnchor: {
		clientX: number;
		clientY: number;
		tx: number;
		ty: number;
		gap: number;
		lens: { power: number; x: number; y: number };
		mode: 'cut' | 'pan' | 'rotate';
	} | null = null;

	const sendZoom = (next: { power: number; x: number; y: number }, tracking = false) => {
		lens = next;
		if (!destroyed) engine.dolly(next.power, next.x, next.y, tracking);
		callbacks.onZoomChange?.(next.power);
	};

	// 位移以画幅宽高为单位，围绕取景点缩放，夹住可平移范围（沿用 YHMX magnifier 的 aim 规则）。
	const aim = (
		source: { power: number; x: number; y: number },
		target: number,
		from: [number, number] = [0, 0],
		to: [number, number] = from
	) => {
		const z = limit(target, 1, 3.36);
		const r = z / source.power;
		const k = z - 1;
		return {
			power: z,
			x: limit(to[0] - (from[0] - source.x) * r, -0.433 * k, 0.371 * k),
			y: limit(to[1] - (from[1] - source.y) * r, -0.409 * k, 0.353 * k)
		};
	};

	const applyLayout = () => {
		if (!width || !height || destroyed) return;
		view = composition(site, width, height, false, cut);
		engine.resize(width, height, dpr, view);
	};

	const initialSize = () => {
		width = host.clientWidth;
		height = host.clientHeight;
		dpr = window.devicePixelRatio || 1;
	};

	try {
		engine = createDiorama(canvas, (data: Record<string, number | boolean>) => {
			if (destroyed) return;
			if (data.lost) {
				callbacks.onLost?.();
				return;
			}
			if (data.frame) {
				if (reportedEpoch !== epoch) {
					reportedEpoch = epoch;
					callbacks.onFirstFrame?.(site, cut);
				}
				callbacks.onFrame?.(Number(data.angle) || 0, Number(data.zoom) || 1);
			}
		});
	} catch {
		return {
			supported: false,
			setSite() {},
			setMode() {},
			setCut() {},
			setGap() {},
			nudgeRotation() {},
			beginDrag() {},
			dragTo() {},
			dragEnd() {},
			resetView() {},
			toggleDetail() {},
			zoomBy() {},
			zoomAt() {},
			setReducedMotion() {},
			setParallax() {},
			setActive() {},
			refreshSize() {},
			destroy() {}
		};
	}

	const refreshSize = () => {
		if (destroyed) return;
		const w = host.clientWidth;
		const h = host.clientHeight;
		if (!w || !h) return;
		const ratio = window.devicePixelRatio || 1;
		if (w === width && h === height && ratio === dpr) return;
		width = w;
		height = h;
		dpr = ratio;
		applyLayout();
	};

	// 鼠标停留时的轻微视差只叠加在旋转偏移上，不改变拖拽锚点。
	const sendRotate = (held = false) => {
		if (destroyed) return;
		const parallax = !reduced && !held;
		engine.rotate(tx + (parallax ? -px * 0.053 : 0), ty + (parallax ? -py * 0.028 : 0), held);
	};

	// 创建即按初始参数排好第一屏（站点 / 分层 / 线稿只建一次）。
	initialSize();
	applyLayout();
	engine.setState({ reduced, trace });
	engine.show(site, 1, true, 0);
	if (cut) engine.separate(gap);
	engine.activate(false);

	const setGapInternal = (value: number, held = false) => {
		if (destroyed || !cut) return;
		gap = limit(value, 0, MAX_GAP);
		engine.separate(gap, held);
		callbacks.onGapChange?.(gap);
	};

	return {
		supported: true,
		setSite(next: number, direction = 1) {
			if (destroyed || site === next) return;
			site = limit(Math.round(next), 0, 2);
			tx = 0;
			ty = 0;
			lens = { power: 1, x: 0, y: 0 };
			callbacks.onZoomChange?.(1);
			applyLayout();
			engine.dolly(1, 0, 0, true);
			epoch++;
			engine.show(site, direction, reduced, Date.now());
			if (cut) engine.separate(gap);
			engine.rotate(0, 0, true);
		},
		setMode(mode: DioramaMode) {
			if (destroyed) return;
			trace = mode === 'ink';
			engine.setState({ reduced, trace });
		},
		setCut(nextCut: boolean) {
			if (destroyed || cut === nextCut) return;
			cut = nextCut;
			tx = 0;
			ty = 0;
			lens = { power: 1, x: 0, y: 0 };
			gap = spread as number;
			callbacks.onZoomChange?.(1);
			callbacks.onGapChange?.(gap);
			applyLayout();
			engine.dolly(1, 0, 0, true);
			epoch++;
			engine.show(site, cut ? -1 : 1, reduced, Date.now());
			engine.separate(gap);
		},
		setGap: setGapInternal,
		nudgeRotation(dx: number, dy: number) {
			if (destroyed) return;
			if (cut) {
				tx += dx * 2.4;
				setGapInternal(gap + dy * 2.523);
			} else {
				tx = limit(tx + dx, -0.644, 0.651);
				ty = limit(ty + dy, -0.145, 0.294);
			}
			sendRotate();
		},
		beginDrag(clientX: number, clientY: number) {
			if (destroyed) return;
			dragAnchor = {
				clientX,
				clientY,
				tx,
				ty,
				gap,
				lens: { ...lens },
				mode: cut ? 'cut' : lens.power > 1.01 ? 'pan' : 'rotate'
			};
		},
		dragTo(clientX: number, clientY: number) {
			if (destroyed || !dragAnchor || !width || !height) return;
			const dx = clientX - dragAnchor.clientX;
			const dy = clientY - dragAnchor.clientY;
			const k = (cut ? 5.91 : 1.54) / Math.max(277, Math.min(width, height) * 0.823);
			if (dragAnchor.mode === 'cut') {
				tx = dragAnchor.tx - dx * k;
				const nextGap = limit(dragAnchor.gap - dy / Math.max(106, height * 0.275), 0, MAX_GAP);
				gap = nextGap;
				engine.separate(nextGap, true);
				callbacks.onGapChange?.(nextGap);
				sendRotate(true);
			} else if (dragAnchor.mode === 'pan') {
				const box = host.getBoundingClientRect();
				const vx = Number(view.x ?? 0.7);
				const vy = Number(view.y ?? 0.5);
				const from: [number, number] = [
					(dragAnchor.clientX - box.left) / width - vx,
					(dragAnchor.clientY - box.top) / height - vy
				];
				const to: [number, number] = [
					(clientX - box.left) / width - vx,
					(clientY - box.top) / height - vy
				];
				sendZoom(aim(dragAnchor.lens, dragAnchor.lens.power, from, to), true);
			} else {
				tx = softBound(dragAnchor.tx - dx * k, -0.644, 0.651);
				ty = softBound(dragAnchor.ty + dy * k * 0.742, -0.145, 0.294);
				sendRotate(true);
			}
		},
		dragEnd(vx: number, vy: number, fromRelease: boolean) {
			if (destroyed) return;
			const mode = dragAnchor?.mode;
			dragAnchor = null;
			if (reduced || !fromRelease || mode === 'pan') return;
			if (cut) {
				tx += limit(vx * 0.131, -1.466, 1.466);
			} else {
				tx = limit(tx + limit(vx * 0.076, -0.136, 0.136), -0.644, 0.651);
				ty = limit(ty + limit(vy * 0.062, -0.074, 0.074), -0.145, 0.294);
			}
			sendRotate(false);
		},
		resetView() {
			if (destroyed) return;
			tx = cut ? nearestAngle(tx, 0, Math.PI * 2) : 0;
			ty = 0;
			if (cut) setGapInternal(spread as number);
			sendZoom({ power: 1, x: 0, y: 0 });
			engine.rotate(tx, 0, false);
		},
		toggleDetail() {
			if (destroyed || cut || !width || !height) return;
			if (lens.power > 1) {
				sendZoom({ power: 1, x: 0, y: 0 });
			} else {
				const frame = detailFrame(site, view, width, height, false) as {
					power: number;
					x: number;
					y: number;
				};
				sendZoom(aim(lens, frame.power, [0, 0], [frame.x, frame.y]));
			}
		},
		zoomBy(factor: number) {
			if (destroyed || cut) return;
			sendZoom(aim(lens, lens.power * factor));
		},
		zoomAt(deltaY: number, deltaMode: number, clientX: number, clientY: number) {
			if (destroyed || cut || !width || !height) return;
			const box = host.getBoundingClientRect();
			const from: [number, number] = [
				(clientX - box.left) / width - Number(view.x ?? 0.7),
				(clientY - box.top) / height - Number(view.y ?? 0.5)
			];
			const amount = limit(deltaY * (deltaMode ? 34 : 1), -186, 186);
			sendZoom(aim(lens, lens.power * Math.exp(-amount * 0.00238), from), true);
		},
		setReducedMotion(value: boolean) {
			if (destroyed) return;
			reduced = value;
			engine.setState({ reduced, trace });
		},
		setParallax(x: number, y: number) {
			if (destroyed) return;
			px = x;
			py = y;
			sendRotate();
		},
		setActive(next: boolean) {
			if (destroyed) return;
			active = next;
			engine.activate(active);
		},
		refreshSize,
		destroy() {
			if (destroyed) return;
			destroyed = true;
			try {
				engine.activate(false);
			} catch {}
			// 立即释放 GPU 资源（dom 被 swup 换掉时 Svelte 不一定走 unmount）。
			try {
				const gl = canvas.getContext('webgl2');
				gl?.getExtension('WEBGL_lose_context')?.loseContext();
			} catch {}
		}
	};
}
