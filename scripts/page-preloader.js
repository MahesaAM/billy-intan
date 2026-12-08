(function () {
	'use strict';

	const overlay = document.getElementById('site-preloader');
	if (!overlay) {
		document.documentElement.classList.remove('page-preloading');
		return;
	}

	const progressText = document.getElementById('site-preloader-progress');
	const progressBar = document.getElementById('site-preloader-bar');
	const progressTrack = overlay.querySelector('[role="progressbar"]');
	const imageTasks = [];
	const backgroundUrls = new Set();
	let finished = false;

	function makeImageEager(image) {
		if (!(image instanceof HTMLImageElement)) return;
		if (image.loading !== 'eager') image.loading = 'eager';
		if (image.decoding !== 'async') image.decoding = 'async';
	}

	document.querySelectorAll('img').forEach(makeImageEager);
	new MutationObserver(function (mutations) {
		for (const mutation of mutations) {
			if (mutation.type === 'attributes') makeImageEager(mutation.target);
			for (const node of mutation.addedNodes) {
				if (node.nodeType !== Node.ELEMENT_NODE) continue;
				if (node.matches('img')) makeImageEager(node);
				node.querySelectorAll('img').forEach(makeImageEager);
			}
		}
	}).observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['loading'],
		childList: true,
		subtree: true
	});

	function updateProgress(done, total) {
		const percentage = total ? Math.round((done / total) * 100) : 100;
		if (progressBar) progressBar.style.width = percentage + '%';
		if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(percentage));
		if (progressText) {
			progressText.textContent = total
				? 'Memuat gambar ' + done + ' dari ' + total + '...'
				: 'Menyelesaikan tampilan...';
		}
	}

	function finish(isFallback) {
		if (finished) return;
		finished = true;
		if (isFallback) {
			if (progressText) progressText.textContent = 'Koneksi lambat, undangan tetap dibuka.';
		} else {
			if (progressBar) progressBar.style.width = '100%';
			if (progressTrack) progressTrack.setAttribute('aria-valuenow', '100');
			if (progressText) progressText.textContent = 'Undangan siap dibuka.';
		}
		document.documentElement.classList.remove('page-preloading');
		overlay.classList.add('is-hidden');
		window.setTimeout(function () { overlay.remove(); }, 450);
	}

	function waitForImage(image) {
		return new Promise(function (resolve) {
			let settled = false;
			const settle = function () {
				if (settled) return;
				settled = true;
				resolve();
			};

			makeImageEager(image);
			if (image.complete) {
				settle();
				return;
			}

			image.addEventListener('load', settle, { once: true });
			image.addEventListener('error', settle, { once: true });
			if (typeof image.decode === 'function') image.decode().then(settle, settle);
		});
	}

	function addBackgroundUrls(value) {
		if (!value || value === 'none') return;
		const urls = value.matchAll(/url\((?:"|')?([^"')]+)(?:"|')?\)/g);
		for (const match of urls) {
			const source = match[1].trim();
			if (!source || /^(data:|blob:)/i.test(source)) continue;
			try { backgroundUrls.add(new URL(source, document.baseURI).href); } catch (error) {}
		}
	}

	function waitForBackground(url) {
		return new Promise(function (resolve) {
			const image = new Image();
			const settle = function () { resolve(); };
			image.onload = settle;
			image.onerror = settle;
			image.src = url;
			if (image.complete) settle();
		});
	}

	function collectBackgrounds() {
		const elements = document.querySelectorAll('body *');
		for (const element of elements) {
			addBackgroundUrls(getComputedStyle(element).backgroundImage);
			addBackgroundUrls(getComputedStyle(element, '::before').backgroundImage);
			addBackgroundUrls(getComputedStyle(element, '::after').backgroundImage);
		}
	}

	function start() {
		collectBackgrounds();

		for (const image of document.images) {
			if (image.getAttribute('width') === '1' && image.getAttribute('height') === '1') continue;
			if (!image.currentSrc && !image.src) continue;
			imageTasks.push(waitForImage(image));
		}

		for (const url of backgroundUrls) imageTasks.push(waitForBackground(url));
		if (document.fonts && document.fonts.ready) imageTasks.push(document.fonts.ready.catch(function () {}));

		let completed = 0;
		const total = imageTasks.length;
		updateProgress(0, total);

		const allReady = Promise.all(imageTasks.map(function (task) {
			return task.catch(function () {}).then(function () {
				completed += 1;
				updateProgress(completed, total);
			});
		}));

		// Keep the invitation accessible on very slow or offline connections.
		const fallbackTimer = window.setTimeout(function () { finish(true); }, 20000);
		allReady.then(function () {
			window.clearTimeout(fallbackTimer);
			window.setTimeout(finish, 180);
		});
	}

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', start, { once: true });
	} else {
		start();
	}
})();
