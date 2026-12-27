<script lang="ts">
	// 首页桌面端 3D 立体总图：移植自 YHMX 首屏的三座程序化站点（雪线观测站 / 海岸环线 / 赤沙阵列）。
	// 只在视口 >= 1100px（桌面侧栏布局）时动态加载 three 与建模代码；移动端既不加载脚本也不建 WebGL 上下文。
	import { onMount } from 'svelte';
	import type { DioramaMode, DioramaStage } from '#lib/diorama/engine';

	const STATIONS = [
		{ no: '01', name: '雪线观测站' },
		{ no: '02', name: '海岸环线' },
		{ no: '03', name: '赤沙阵列' }
	];
	const MAX_GAP = 2.048;
	const MIN_DESKTOP = '(min-width: 1100px)';
	const REDUCED = '(prefers-reduced-motion: reduce)';
	const DARK = '(prefers-color-scheme: dark)';

	// 日轮外圈的 120 根刻度（每 30° 一长、15° 一中），转子角度跟相机方位角走。
	const polar = (r: number, deg: number): [number, number] => {
		const a = (deg * Math.PI) / 180;
		return [+(r * Math.sin(a)).toFixed(2), +(-r * Math.cos(a)).toFixed(2)];
	};
	const dialTicks = Array.from({ length: 120 }, (_, i) => {
		const deg = (360 * i) / 120;
		const [x1, y1] = polar(194, deg);
		const [x2, y2] = polar(i % 10 === 0 ? 220 : i % 5 === 0 ? 208 : 201, deg);
		return { x1, y1, x2, y2, w: i % 10 === 0 ? 2.2 : 0.75 };
	});

	// SSR 与水合一致的稳定 id（SVG pattern / range label 用）。
	const uid = $props.id();

	type EngineModule = typeof import('#lib/diorama/engine');

	let site = $state(0);
	let mode = $state<DioramaMode>('white');
	let cut = $state(false);
	let gap = $state(1.39);
	let power = $state(1);
	let loading = $state(false);
	let ready = $state(false);
	let unavailable = $state(false);
	let spinning = $state(false);
	let darkTheme = $state(false);
	let bearingText = $state('');
	let flowPath = $state('');

	let rootEl: HTMLElement | undefined = $state();
	let canvasEl: HTMLCanvasElement | undefined = $state();
	let inputEl: HTMLDivElement | undefined = $state();
	let rotorEl: SVGGElement | undefined = $state();
	let contourCanvas: HTMLCanvasElement | undefined = $state();

	let stage: DioramaStage | null = null;
	let engineMod: EngineModule | null = null;
	// 等高线路径只随站点变化，缓存起来切页回来不用重算。
	const contourFlowCache = new Map<number, string>();

	let gapPct = $derived(Math.round((gap / MAX_GAP) * 100));
	let modeLabel = $derived(cut ? '分层' : mode === 'ink' ? '线稿' : '白模');

	function flowPathFor(n: number, mod: EngineModule): string {
		const cached = contourFlowCache.get(n);
		if (cached !== undefined) return cached;
		const path = mod
			.isolines(n, 26)
			.filter((_: unknown, i: number) => i % 4 === 3)
			.flatMap((item: { paths: number[][][] }) => item.paths)
			.filter((pts: number[][]) => pts.length > 25)
			.map(
				(pts: number[][]) =>
					'M' + pts.map((pt) => pt.map((v) => +(v * 450 + 450).toFixed(1)).join(',')).join('L')
			)
			.join('');
		contourFlowCache.set(n, path);
		return path;
	}

	function drawSiteContours() {
		if (!engineMod || !contourCanvas) return;
		engineMod.printMap(contourCanvas, site, {
			size: 900,
			color: darkTheme ? '#d4d4d4' : '#161616',
			width: 1.1,
			levels: 26,
			dots: false
		});
		flowPath = flowPathFor(site, engineMod);
	}

	function selectSite(n: number) {
		if (n === site) return;
		const dir = Math.sign(n - site) || 1;
		site = n;
		if (stage) {
			ready = false;
			stage.setSite(n, dir);
			stage.setMode(mode);
			if (cut) stage.setGap(gap);
		}
		drawSiteContours();
	}

	function setViewMode(next: DioramaMode) {
		mode = next;
		stage?.setMode(next);
	}

	function toggleCut() {
		cut = !cut;
		gap = 1.39;
		if (stage) {
			ready = false;
			stage.setCut(cut);
			stage.setMode(mode);
		}
	}

	function resetView() {
		stage?.resetView();
	}

	function toggleDetail() {
		stage?.toggleDetail();
	}

	function zoomBy(factor: number) {
		stage?.zoomBy(factor);
	}

	function onGapInput(e: Event) {
		const ratio = Number((e.currentTarget as HTMLInputElement).value) / 100;
		gap = ratio * MAX_GAP;
		stage?.setGap(gap);
	}

	onMount(() => {
		const desktopMq = window.matchMedia(MIN_DESKTOP);
		const reducedMq = window.matchMedia(REDUCED);
		const darkMq = window.matchMedia(DARK);
		const heroEl = rootEl?.closest('.hero') as HTMLElement | null;
		let disposed = false;
		let loadSeq = 0;
		let visible = true;
		let lastHead = -1;
		let lastRotorDeg = Number.NaN;
		let lastDrawnSite = -1;
		let lastDrawnDark = false;
		let io: IntersectionObserver | null = null;
		let ro: ResizeObserver | null = null;
		let themeObserver: MutationObserver | null = null;
		let detachObserver: MutationObserver | null = null;

		const computeDark = () =>
			document.documentElement.dataset.theme
				? document.documentElement.dataset.theme === 'dark'
				: darkMq.matches;

		const markHero = (value: 'ready' | 'off') => {
			if (!heroEl) return;
			if (value === 'ready') heroEl.dataset.diorama = 'ready';
			else delete heroEl.dataset.diorama;
		};

		const stageCallbacks = {
			onFirstFrame(s: number) {
				if (disposed || s !== site) return;
				ready = true;
				loading = false;
				markHero('ready');
			},
			onFrame(angle: number, zoom: number) {
				const deg = (angle * 180) / Math.PI;
				const head = ((Math.round(deg) % 360) + 360) % 360;
				if (head !== lastHead) {
					lastHead = head;
					bearingText = String(head).padStart(3, '0') + '°';
				}
				if (rotorEl) {
					const rot = +(-deg).toFixed(2);
					if (rot !== lastRotorDeg) {
						lastRotorDeg = rot;
						rotorEl.style.transform = `rotate(${rot}deg)`;
					}
				}
				if (Math.abs(zoom - power) > 0.02) power = zoom;
			},
			onGapChange(g: number) {
				gap = g;
			},
			onZoomChange(p: number) {
				power = p;
			},
			onLost() {
				if (disposed) return;
				ready = false;
				unavailable = true;
				markHero('off');
			}
		};

		function syncActive() {
			stage?.setActive(visible && !document.hidden);
		}

		function drawContoursIfNeeded() {
			if (!engineMod || (site === lastDrawnSite && darkTheme === lastDrawnDark)) return;
			lastDrawnSite = site;
			lastDrawnDark = darkTheme;
			drawSiteContours();
		}

		async function mountEngine() {
			if (disposed || stage || !desktopMq.matches || !canvasEl || !rootEl) return;
			const seq = ++loadSeq;
			loading = true;
			try {
				const mod = await import('#lib/diorama/engine');
				if (disposed || seq !== loadSeq || !desktopMq.matches || !canvasEl) return;
				engineMod = mod;
				darkTheme = computeDark();
				const created = mod.createStage(canvasEl, rootEl, stageCallbacks, {
					site,
					mode,
					cut,
					reduced: reducedMq.matches
				});
				if (!created.supported) {
					unavailable = true;
					loading = false;
					return;
				}
				stage = created;
				ready = false;
				lastDrawnSite = -1;
				drawContoursIfNeeded();

				ro = new ResizeObserver(() => stage?.refreshSize());
				ro.observe(rootEl);
				io = new IntersectionObserver(
					(entries) => {
						visible = entries[0]?.isIntersecting ?? true;
						syncActive();
					},
					{ threshold: 0.02 }
				);
				io.observe(rootEl);
				syncActive();
			} catch {
				if (!disposed && seq === loadSeq) {
					unavailable = true;
					loading = false;
				}
			}
		}

		function unmountEngine() {
			loadSeq++;
			stage?.destroy();
			stage = null;
			ro?.disconnect();
			io?.disconnect();
			ro = null;
			io = null;
			ready = false;
			markHero('off');
		}

		function onDesktopChange() {
			if (desktopMq.matches) mountEngine();
			else unmountEngine();
		}
		function onReducedChange() {
			stage?.setReducedMotion(reducedMq.matches);
		}
		function onThemeChange() {
			darkTheme = computeDark();
			drawContoursIfNeeded();
		}
		function onVisibility() {
			stage?.setActive(!document.hidden && visible);
		}
		function onBeforeSwap() {
			unmountEngine();
		}

		desktopMq.addEventListener('change', onDesktopChange);
		reducedMq.addEventListener('change', onReducedChange);
		darkMq.addEventListener('change', onThemeChange);
		document.addEventListener('visibilitychange', onVisibility);
		document.addEventListener('astro:before-swap', onBeforeSwap);

		themeObserver = new MutationObserver(onThemeChange);
		themeObserver.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme']
		});

		// swup 直接替换 #swup-container 时 Svelte 不一定收到 unmount：根节点一脱离文档就释放 WebGL。
		if (rootEl) {
			detachObserver = new MutationObserver(() => {
				if (rootEl && !rootEl.isConnected) cleanup();
			});
			detachObserver.observe(document.body, { childList: true, subtree: true });
		}

		let cleaned = false;
		function cleanup() {
			if (cleaned) return;
			cleaned = true;
			disposed = true;
			unmountEngine();
			desktopMq.removeEventListener('change', onDesktopChange);
			reducedMq.removeEventListener('change', onReducedChange);
			darkMq.removeEventListener('change', onThemeChange);
			document.removeEventListener('visibilitychange', onVisibility);
			document.removeEventListener('astro:before-swap', onBeforeSwap);
			themeObserver?.disconnect();
			detachObserver?.disconnect();
		}

		// 指针拖拽、键盘、Shift+滚轮、鼠标视差
		const input = inputEl;
		let drag: {
			id: number;
			x: number;
			y: number;
			px: number;
			py: number;
			time: number;
			vx: number;
			vy: number;
			moved: boolean;
		} | null = null;

		const onPointerDown = (e: PointerEvent) => {
			if (!stage || e.button !== 0 || !e.isPrimary || drag) return;
			drag = {
				id: e.pointerId,
				x: e.clientX,
				y: e.clientY,
				px: e.clientX,
				py: e.clientY,
				time: e.timeStamp,
				vx: 0,
				vy: 0,
				moved: false
			};
			stage.beginDrag(e.clientX, e.clientY);
			input?.setPointerCapture(e.pointerId);
		};
		const onPointerMove = (e: PointerEvent) => {
			if (!stage || !drag || drag.id !== e.pointerId || !rootEl) return;
			const totalX = e.clientX - drag.x;
			const totalY = e.clientY - drag.y;
			if (!drag.moved && Math.hypot(totalX, totalY) < 3) return;
			drag.moved = true;
			spinning = true;
			const k =
				(cut ? 5.91 : 1.54) / Math.max(277, Math.min(rootEl.clientWidth, rootEl.clientHeight) * 0.823);
			const dt = Math.max(0.006, (e.timeStamp - drag.time) * 0.001);
			stage.dragTo(e.clientX, e.clientY);
			drag.vx = ((drag.px - e.clientX) * k) / dt;
			drag.vy = ((e.clientY - drag.py) * k * 0.742) / dt;
			drag.px = e.clientX;
			drag.py = e.clientY;
			drag.time = e.timeStamp;
		};
		const onPointerEnd = (e: PointerEvent) => {
			if (!drag || drag.id !== e.pointerId) return;
			stage?.dragEnd(drag.vx, drag.vy, e.type === 'pointerup' && e.timeStamp - drag.time < 80);
			drag = null;
			spinning = false;
		};
		const onDblClick = () => stage?.resetView();
		const onKeyDown = (e: KeyboardEvent) => {
			if (!stage || e.ctrlKey || e.altKey || e.metaKey) return;
			const k = e.key.toLowerCase();
			const step: Record<string, [number, number]> = {
				a: [-0.115, 0],
				arrowleft: [-0.115, 0],
				d: [0.115, 0],
				arrowright: [0.115, 0],
				w: [0, 0.064],
				arrowup: [0, 0.064],
				s: [0, -0.064],
				arrowdown: [0, -0.064]
			};
			if (step[k]) {
				e.preventDefault();
				stage.nudgeRotation(step[k][0], step[k][1]);
			} else if (k === 'home' || k === '0') {
				e.preventDefault();
				stage.resetView();
			} else if (k === '+' || k === '=') {
				e.preventDefault();
				stage.zoomBy(1.244);
			} else if (k === '-') {
				e.preventDefault();
				stage.zoomBy(1 / 1.244);
			} else if (k === 'c' && !e.repeat) {
				e.preventDefault();
				toggleCut();
			}
		};
		const onWheel = (e: WheelEvent) => {
			if (!stage || !e.shiftKey || e.ctrlKey || e.metaKey || cut || !e.deltaY) return;
			e.preventDefault();
			stage.zoomAt(e.deltaY, e.deltaMode, e.clientX, e.clientY);
		};
		const onHeroMove = (e: PointerEvent) => {
			if (!stage || drag || !heroEl || reducedMq.matches) return;
			const box = heroEl.getBoundingClientRect();
			stage.setParallax(
				(e.clientX - box.left) / box.width - 0.5,
				(e.clientY - box.top) / box.height - 0.5
			);
		};
		const onHeroLeave = () => stage?.setParallax(0, 0);

		input?.addEventListener('pointerdown', onPointerDown);
		input?.addEventListener('pointermove', onPointerMove);
		input?.addEventListener('pointerup', onPointerEnd);
		input?.addEventListener('pointercancel', onPointerEnd);
		input?.addEventListener('lostpointercapture', onPointerEnd);
		input?.addEventListener('dblclick', onDblClick);
		input?.addEventListener('keydown', onKeyDown);
		input?.addEventListener('wheel', onWheel, { passive: false });
		heroEl?.addEventListener('pointermove', onHeroMove);
		heroEl?.addEventListener('pointerleave', onHeroLeave);

		darkTheme = computeDark();
		mountEngine();

		return () => {
			input?.removeEventListener('pointerdown', onPointerDown);
			input?.removeEventListener('pointermove', onPointerMove);
			input?.removeEventListener('pointerup', onPointerEnd);
			input?.removeEventListener('pointercancel', onPointerEnd);
			input?.removeEventListener('lostpointercapture', onPointerEnd);
			input?.removeEventListener('dblclick', onDblClick);
			input?.removeEventListener('keydown', onKeyDown);
			input?.removeEventListener('wheel', onWheel);
			heroEl?.removeEventListener('pointermove', onHeroMove);
			heroEl?.removeEventListener('pointerleave', onHeroLeave);
			cleanup();
		};
	});
</script>

<div class="stage" class:is-ink={mode === 'ink'} class:is-cut={cut} bind:this={rootEl} data-site={site + 1}>
	<!-- 纸面与背景制图层（不参与交互） -->
	<div class="bg" aria-hidden="true">
		<svg class="grid-paper" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
			<defs>
				<pattern id={uid} width="50" height="50" patternUnits="userSpaceOnUse">
					<path d="M0 0H50V50H0Z" fill="none" stroke="currentColor" stroke-width="0.6" opacity="0.16" />
				</pattern>
			</defs>
			<rect width="1600" height="1000" fill="url(#{uid})" />
		</svg>

		<div class="contour-wrap">
			<canvas class="contour-canvas" bind:this={contourCanvas} width="900" height="900"></canvas>
			<svg class="contour-svg" viewBox="0 0 900 900" fill="none">
				<path
					d={flowPath}
					stroke="currentColor"
					stroke-width="2.2"
					stroke-linecap="round"
					stroke-dasharray="28 378 5 40 96 280"
				/>
			</svg>
		</div>

		<div class="heliograph">
			<div class="sun-ring"></div>
			<div class="sun"></div>
			<svg viewBox="-280 -280 560 560">
				<g fill="none" stroke="currentColor">
					<circle r="189" stroke-width="0.84" opacity="0.6" />
					<circle r="241" stroke-width="0.68" opacity="0.27" />
					<circle r="268" stroke-width="0.8" stroke-dasharray="0.72 4.2" opacity="0.5" />
					<g class="rotor" bind:this={rotorEl}>
						{#each dialTicks as t, i (i)}
							<line x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke-width={t.w} opacity="0.62" />
						{/each}
						{#each [0, 1, 2, 3] as k (k)}
							<path transform={`rotate(${k * 90 + 21})`} d="M-4 -237L0 -249L4 -237Z" fill="currentColor" stroke="none" />
						{/each}
					</g>
				</g>
			</svg>
		</div>

		{#if site === 1}
			<svg class="sea-orbit" viewBox="-500 -196 1000 392" fill="none">
				<g>
					<ellipse rx="458" ry="78" stroke="currentColor" stroke-width="0.9" stroke-dasharray="1 4.5" opacity="0.57" />
					<ellipse rx="465" ry="84" stroke="var(--ef-paper)" stroke-width="2" />
					<ellipse rx="477" ry="94" pathLength="1000" stroke="currentColor" stroke-width="1.1" opacity="0.44" />
					<ellipse rx="483" ry="101" stroke="var(--ef-paper)" stroke-width="3.4" />
					<ellipse rx="482" ry="98" pathLength="1000" class="orbit-accent" stroke-width="4" stroke-dasharray="179 35 24 6 101 162 228 41 26 198" />
					<ellipse rx="486" ry="106" stroke="currentColor" stroke-width="0.94" opacity="0.43" stroke-dasharray="4.6 8.6" />
				</g>
			</svg>
		{/if}

		{#if !cut}
			<span class="station-no">{STATIONS[site].no}</span>
		{/if}
	</div>

	<!-- 三维画布与交互层 -->
	<div class="canvas-wrap" class:ready>
		<canvas class="stage-canvas" bind:this={canvasEl} aria-hidden="true"></canvas>
	</div>
	<div
		class="stage-input"
		class:spinning
		bind:this={inputEl}
		role="group"
		tabindex="0"
		aria-label={cut
			? `三维立体总图，当前${STATIONS[site].name}分层视图。横向拖动旋转，竖向拖动调整层间距；方向键或 W A S D 调整，Home 回正`
			: `三维立体总图，当前${STATIONS[site].name}${mode === 'ink' ? '线稿' : '白模'}视图。拖动旋转，双击回正，按住 Shift 滚轮或加减键缩放，W A S D 旋转`}
	></div>

	<!-- 右上实时读数 -->
	<div class="stage-status ef-field" aria-hidden="true">
		<span><b class="no">{STATIONS[site].no}</b> / 03</span>
		<span>{modeLabel}</span>
		{#if power > 1.01 && !cut}
			<span class="zoom-read">{power.toFixed(2)}×</span>
		{/if}
		{#if bearingText}
			<span class="bearing">{bearingText}</span>
		{/if}
	</div>

	<!-- 底部操作坞 -->
	<div class="dock-wrap">
		{#if cut}
			<div class="gap-bar">
				<label for={`${uid}-gap`}>层间距</label>
				<input
					id={`${uid}-gap`}
					type="range"
					min="0"
					max="100"
					value={gapPct}
					oninput={onGapInput}
				/>
				<output for={`${uid}-gap`}>{gapPct}%</output>
			</div>
		{/if}
		<div class="dock" role="toolbar" aria-label="三维模型控制">
			<div class="chip-row" role="group" aria-label="选择沿线站点">
				{#each STATIONS as st, i (st.no)}
					<button
						type="button"
						class="ef-chip station-chip"
						aria-pressed={site === i}
						onclick={() => selectSite(i)}
					>
						<span class="n">{st.no}</span>{st.name}
					</button>
				{/each}
			</div>
			<div class="btn-row" role="group" aria-label="模型视图">
				<button type="button" class="ef-btn small mode-btn" aria-pressed={mode === 'white' && !cut} onclick={() => setViewMode('white')}>白模</button>
				<button type="button" class="ef-btn small mode-btn" aria-pressed={mode === 'ink' && !cut} onclick={() => setViewMode('ink')}>线稿</button>
				<button type="button" class="ef-btn small mode-btn" aria-pressed={cut} onclick={toggleCut}>分层</button>
			</div>
			<div class="btn-row" role="group" aria-label="视角操作">
				<button type="button" class="ef-btn small tool-btn" disabled={cut} aria-pressed={power > 1.01} onclick={toggleDetail}>
					{power > 1.01 ? '全景' : '近观'}
				</button>
				<button type="button" class="ef-btn small icon-btn" disabled={cut} aria-label="缩小模型" title="缩小模型（-）" onclick={() => zoomBy(1 / 1.244)}>−</button>
				<button type="button" class="ef-btn small icon-btn" disabled={cut} aria-label="放大模型" title="放大模型（+）" onclick={() => zoomBy(1.244)}>＋</button>
				<button type="button" class="ef-btn small tool-btn" onclick={resetView}>回正</button>
			</div>
		</div>
		<p class="hint ef-field">
			{#if cut}
				横拖旋转 · 竖拖调层间距 · 双击回正
			{:else}
				拖动旋转 · Shift+滚轮缩放 · 双击回正
			{/if}
			{#if loading}
				<span class="loading-note">建模中…</span>
			{/if}
			{#if unavailable}
				<span class="loading-note">当前浏览器未启用 WebGL2</span>
			{/if}
		</p>
	</div>
</div>

<style>
	.stage {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		container-type: size;
		user-select: none;
	}

	.bg {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		overflow: hidden;
	}
	.grid-paper {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		color: var(--ef-ink);
		opacity: 0.55;
		mask-image: linear-gradient(90deg, transparent 18%, #000 44%, #000 100%);
		-webkit-mask-image: linear-gradient(90deg, transparent 18%, #000 44%, #000 100%);
	}

	.contour-wrap {
		position: absolute;
		left: 24%;
		top: -24%;
		width: min(76cqw, 116cqh);
		aspect-ratio: 1;
		transform: rotate(-10deg);
		color: var(--ef-ink);
		pointer-events: none;
		mask-image: radial-gradient(ellipse 50% 48% at 52% 46%, #000 18%, transparent 86%);
		-webkit-mask-image: radial-gradient(ellipse 50% 48% at 52% 46%, #000 18%, transparent 86%);
	}
	.contour-canvas,
	.contour-svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.contour-canvas {
		opacity: 0.34;
	}
	.contour-svg {
		opacity: 0.38;
	}

	.heliograph {
		position: absolute;
		left: 68.5%;
		top: 44%;
		width: min(56cqw, 88cqh);
		aspect-ratio: 1;
		transform: translate(calc(-50% - var(--mx) * 16px), calc(-50% - var(--my) * 12px));
		color: var(--ef-ink);
	}
	.heliograph svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		opacity: 0.75;
	}
	.rotor {
		transform-origin: center;
		transform-box: view-box;
	}
	.sun {
		position: absolute;
		inset: 21%;
		border-radius: 50%;
		background: var(--ef-signal);
		opacity: 0.92;
	}
	.sun-ring {
		position: absolute;
		inset: 18%;
		border-radius: 50%;
		border: 1px solid currentColor;
		opacity: 0.32;
	}
	/* 线稿模式把日轮压成细环，不抢线稿的对比 */
	.stage.is-ink .sun {
		opacity: 0.28;
	}
	.stage.is-ink .sun-ring {
		opacity: 0.85;
		border: 2px solid var(--ef-trace);
	}

	.station-no {
		position: absolute;
		left: 68%;
		top: 3%;
		transform: translateX(-50%) skewX(-5deg);
		font-family: var(--ef-font-ui);
		font-stretch: var(--ef-wider);
		font-weight: 800;
		font-size: min(23cqw, 44cqh);
		line-height: 1;
		letter-spacing: -0.03em;
		color: var(--ef-ink);
		opacity: 0.3;
		mask-image: radial-gradient(#000 1.35px, transparent 1.75px) 0 0 / 5px 5px;
		-webkit-mask-image: radial-gradient(#000 1.35px, transparent 1.75px) 0 0 / 5px 5px;
		white-space: nowrap;
	}

	.sea-orbit {
		position: absolute;
		top: 33%;
		left: 75%;
		width: min(58cqw, 92cqh);
		transform: translate(-50%, -50%) rotate(-16deg);
		color: var(--ef-ink);
		opacity: 0.52;
		overflow: visible;
	}
	.sea-orbit .orbit-accent {
		stroke: var(--ef-trace);
	}

	.canvas-wrap {
		position: absolute;
		inset: 0 0 2.75rem 0;
		z-index: 1;
		pointer-events: none;
	}
	.stage-canvas {
		display: block;
		width: 100%;
		height: 100%;
		mask-image:
			linear-gradient(96deg, transparent 4%, #0008 16%, #000 28%, #000 97%, transparent 100%),
			linear-gradient(180deg, #0000 0%, #000 8%, #000 84%, #0002 94%, transparent 100%);
		-webkit-mask-composite: source-in;
		mask-composite: intersect;
	}

	.stage-input {
		position: absolute;
		inset: 0 0 2.75rem 0;
		z-index: 2;
		cursor: grab;
		touch-action: pan-y;
		outline: none;
	}
	.stage-input.spinning {
		cursor: grabbing;
	}
	.stage-input:focus-visible {
		box-shadow: inset 0 0 0 2px var(--ef-trace);
	}

	.stage-status {
		position: absolute;
		top: 1.25rem;
		right: var(--ef-pad);
		z-index: 3;
		display: flex;
		align-items: baseline;
		gap: 0.75rem;
		margin: 0;
		padding: 0.3rem 0.75rem;
		background: var(--ef-paper);
		border: 1px solid var(--ef-rule);
		font-size: 0.75rem;
		pointer-events: none;
	}
	.stage-status > span + span::before {
		content: '/';
		margin-right: 0.75rem;
		color: var(--ef-rule);
	}
	.stage-status .no {
		font-weight: 800;
		color: var(--ef-ink);
	}
	.stage-status .bearing {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--ef-ink);
	}

	.dock-wrap {
		position: absolute;
		left: 34%;
		right: var(--ef-pad);
		bottom: 3.5rem;
		z-index: 3;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.5rem;
		pointer-events: none;
	}
	.dock {
		pointer-events: auto;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 0.6rem 0.85rem;
		padding: 0.55rem 0.7rem;
		background: var(--ef-panel);
		border: 1px solid var(--ef-rule);
		border-top: 2px solid var(--ef-ink);
	}
	.chip-row,
	.btn-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
	}
	.dock :global(.station-chip) {
		padding: 0.28rem 0.85rem 0.28rem 0.55rem;
		font-weight: 600;
		cursor: pointer;
	}
	.dock :global(.mode-btn[aria-pressed='true']),
	.dock :global(.tool-btn[aria-pressed='true']) {
		--fill: var(--ef-ink);
		color: var(--ef-panel);
	}
	.dock :global(.icon-btn) {
		padding: 0.3rem 0.85rem;
	}

	.gap-bar {
		pointer-events: auto;
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.4rem 0.8rem;
		background: var(--ef-panel);
		border: 1px solid var(--ef-rule);
		font-size: 0.8rem;
	}
	.gap-bar input[type='range'] {
		width: 9rem;
		accent-color: var(--ef-ink);
		cursor: pointer;
	}
	.gap-bar output {
		font-family: var(--ef-font-ui);
		font-stretch: var(--ef-wide);
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		min-width: 2.8em;
		text-align: right;
	}

	.hint {
		margin: 0;
		font-size: 0.75rem;
		color: var(--ef-ink-2);
		text-align: right;
		pointer-events: none;
	}
	.loading-note {
		margin-left: 0.75rem;
		color: var(--ef-ink);
		font-weight: 700;
	}
</style>
