/**
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ x: number, y: number, w: number, h: number }} Rect
 */
/**
 * @typedef {JSONValue[]} JSONArrayValue
 * @typedef {{ [k: string]: JSONValue }} JSONObjectValue
 * @typedef {string | number | boolean | null | JSONObjectValue | JSONArrayValue} JSONValue
 */

/** @type {(items: number[]) => number} */
const avg = (items) => { return items.reduce((a, b) => a+b) / items.length; }

/** @type {(a: Point, b: Point) => number} */
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

/** @type {(n: JSONValue, min: number, max?: number, step?: number) => number} */
function clamp(n, min, max = Infinity, step = 1) {
	if (typeof n != "number") throw new Error("expected number, got " + JSON.stringify(n));
	return Number.isFinite(n) ? Math.min(Math.max(Math.round(n/step)*step, min), max) : min;
}

/** @type {(message: string) => never} */
function die(message) { throw new Error(message); }

class Utils {
	/**
	 * @param {string} id
	 * @returns {HTMLElement}
	 */
	static requireElement(id) {
		var e = document.getElementById(id)
		if (e == null) throw new Error("Missing element with id " + id)
		return e
	}
	/**
	 * @param {string} hex
	 * @returns {{ r: number, g: number, b: number }}
	 */
	static colorHexToRGB(hex) {
		return {
			r: parseInt(hex.substring(1, 3), 16),
			g: parseInt(hex.substring(3, 5), 16),
			b: parseInt(hex.substring(5, 7), 16)
		};
	}
	/**
	 * @param {{ r: number, g: number, b: number }} rgb
	 * @returns {string}
	 */
	static colorRGBToHex(rgb) {
		return "#" + rgb.r.toString(16).padStart(2, '0') + rgb.g.toString(16).padStart(2, '0') + rgb.b.toString(16).padStart(2, '0');
	}
	/** @param {number} duration */
	static formatDuration(duration) {
		if (duration < 3600) {
			let m = Math.floor(duration / 60);
			let s = duration % 60;
			if (s % 1 == 0) return `${m}:${s.toString().padStart(2, '0')}`;
			else return `${m}:${Math.floor(s).toString().padStart(2, '0')}.${(s%1).toFixed(2).substring(2)}`;
		} else {
			let h = Math.floor(duration / 3600);
			let m = Math.floor(duration / 60) % 60;
			let s = duration % 60;
			if (s % 1 == 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
			else return `${h}:${m.toString().padStart(2, '0')}:${Math.floor(s).toString().padStart(2, '0')}.${(s%1).toFixed(2).substring(2)}`;
		}
	}
	/**
	 * @param {JSONValue} data
	 * @returns {Rect}
	 */
	static parseRect(data) {
		let r = Utils.obj(data, ["x", "y", "w", "h"]);
		return {
			x: clamp(r.x, -Infinity),
			y: clamp(r.y, -Infinity),
			w: clamp(r.w, 1),
			h: clamp(r.h, 1)
		};
	}
	/**
	 * @param {{ x: number, y: number }} point
	 * @param {{ x: number, y: number, width: number, height: number }} rect
	 */
	static pointInsideRect(point, rect) {
		return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height
	}
	/**
	 * @param {number} num
	 * @param {number} bits
	 */
	static roundToSignificantDigitsBinary(num, bits) {
		if (num === 0) return 0;
		var exponent = Math.floor(Math.log2(Math.abs(num)));
		var precision = Math.pow(2, bits - 1 - exponent);
		return Math.round(num * precision) / precision;
	}
	/**
	 * @template {string} T
	 * @param {JSONValue} jsonData
	 * @param {T[]} keys
	 * @returns {Record<T, JSONValue>}
	 */
	static obj(jsonData, keys) {
		/** @type {Record<T, JSONValue>} */
		// @ts-ignore
		let obj = {};
		if (typeof jsonData !== "object" || jsonData === null || jsonData instanceof Array) {
			throw new Error("Expected object but got " + JSON.stringify(jsonData));
		}
		for (let key of keys) {
			if (!(key in jsonData)) throw new Error(`Missing key ${JSON.stringify(key)}`);
			obj[key] = jsonData[key];
		}
		return obj;
	}
	/**
	 * @template {string} T
	 * @template V
	 * @param {T[]} keys
	 * @param {(data: Record<T, JSONValue>) => V} func
	 * @returns {(data: JSONValue) => V}
	 */
	static bindObj(keys, func) {
		return (data) => func(this.obj(data, keys));
	}
	/**
	 * @template T
	 * @template V
	 * @param {{ [x: string]: T }} obj
	 * @param {(k: string, v: T) => V} func
	 * @returns {{ [x: string]: V }}
	 */
	static mapValues(obj, func) {
		return Object.fromEntries(Object.entries(obj).map((v) => [v[0], func(v[0], v[1])]));
	}
	/**
	 * Uses canvas.measureText to compute and return the width of the given text of given font in pixels.
	 *
	 * @param {String} text The text to be rendered.
	 * @param {String} font The css font descriptor that text is to be rendered with (e.g. "bold 14px verdana").
	 *
	 * @see https://stackoverflow.com/questions/118241/calculate-text-width-with-javascript/21015393#21015393
	 */
	static getTextSize(text, font) {
		// re-use canvas object for better performance
		/** @type {HTMLCanvasElement} */
		// @ts-ignore
		const canvas = Utils.getTextSize.canvas || (Utils.getTextSize.canvas = document.createElement("canvas"));
		const context = canvas.getContext("2d");
		if (context == null) throw new Error("can't measure text because context is null");
		context.font = font;
		const metrics = context.measureText(text);
		return { x: metrics.width, y: metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent, baseline: metrics.fontBoundingBoxAscent };
	}
	/**
	 * @param {string} text
	 * @param {number} fontSize
	 * @param {string} color
	 */
	static renderText(text, fontSize, color) {
		var font = fontSize + "px sans-serif";
		var size = Utils.getTextSize(text, font);
		var image = new OffscreenCanvas(size.x, size.y);
		var ctx = image.getContext('2d');
		if (ctx == null) throw new Error("can't render text because context is null");
		ctx.font = font;
		ctx.fillStyle = color;
		ctx.fillText(text, 0, size.baseline);
		return image;
	}
	/**
	 * @param {Blob} blob
	 * @param {string} filename
	 */
	static downloadBlob(blob, filename) {
		var url = URL.createObjectURL(blob);
		// Create link element
		var a = document.createElement('a');
		a.setAttribute("style", "display: none;")
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		// Cleanup
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	}
	/**
	 * @param {AudioBuffer} audioBuffer
	 * @param {number} startTimeSec
	 * @param {number} endTimeSec
	 */
	static async getAudioLoudness(audioBuffer, startTimeSec, endTimeSec) {
		// convert time to sample indexes
		var startSample = Math.round(Math.floor(Math.max(                 0, startTimeSec) * audioBuffer.sampleRate));
		var endSample =   Math.round(Math.floor(Math.min(audioBuffer.duration, endTimeSec) * audioBuffer.sampleRate));
		if (startSample >= endSample) throw new Error("Invalid time window selection.");
		// Calculate RMS
		const channelData = audioBuffer.getChannelData(0);
		let sumOfSquares = 0;
		let sampleCount = 0;
		for (let i = startSample; i < endSample; i++) {
			sumOfSquares += channelData[i] * channelData[i];
			sampleCount++;
		}
		const rms = Math.sqrt(sumOfSquares / sampleCount);
		return 5 * rms;
	}
}
class BlobStore {
	/** @type {Object<string, Blob>} */
	static BLOBS = {};
	/** @param {Blob} blob */
	static async hashBlob(blob) {
		var arrayBuffer = await blob.arrayBuffer();
		// Calculate the hash using Web Crypto API
		var hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
		// convert to hex string
		var hashArray = [...new Uint8Array(hashBuffer)];
		var hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
		return hashHex;
	}
	/** @param {Blob} blob */
	static async save(blob) {
		let existingKey = Object.keys(this.BLOBS).find((v) => this.BLOBS[v] == blob);
		if (existingKey != undefined) return existingKey;
		// Hash
		let hash = await this.hashBlob(blob);
		this.BLOBS[hash] = blob;
		return hash;
	}
	/** @param {string} hash */
	static get(hash) {
		if (! Object.keys(this.BLOBS).includes(hash)) throw new Error(`Blob not found: ${hash}`);
		return this.BLOBS[hash];
	}
}
/** @template T */
class Progress {
	constructor() {
		this.progress = 0;
		/** @type {((pv: number) => void)[]} */
		this.onProgressUpdated = [];
		/** @type {((reason: string, additionalInfo: Object) => void)[]} */
		this.onCrash = [];
		/** @type {{ done: false } | { done: true, value: T }} */
		this.result = { done: false };
		/**
		 * @private
		 * @type {(r: T) => any}
		 */
		this._setResult = (r) => setTimeout(() => this._setResult(r), 10);
		/** @type {Promise<T>} */
		this.promise = new Promise((resolve, reject) => {
			this._setResult = (r) => {
				this.result = { done: true, value: r };
				resolve(r);
			}
			this.onCrash.push((reason, additionalInfo) => reject(reason));
		});
	}
	/**
	 * @template T
	 * @param {T} value
	 * @returns {Progress<T>}
	 */
	static instant(value) {
		/** @type {Progress<T>} */
		let p = new Progress();
		queueMicrotask(() => {
			p.setProgress(1);
			p.setResult(value);
		})
		return p;
	}
	/**
	 * @template T
	 * @param {string} reason
	 * @param {Object} additionalInfo
	 * @returns {Progress<T>}
	 */
	static instacrash(reason, additionalInfo) {
		/** @type {Progress<T>} */
		let p = new Progress();
		p.crash(reason, additionalInfo);
		return p;
	}
	/** @param {number} p */
	setProgress(p) {
		this.progress = p;
		this.onProgressUpdated.forEach((f) => f(p));
	}
	/** @param {T} r */
	setResult(r) {
		this._setResult(r);
	}
	/**
	 * @param {string} reason
	 * @param {Object} additionalInfo
	 */
	crash(reason, additionalInfo, log = true) {
		if (log) {
			console.trace(reason, additionalInfo);
		}
		queueMicrotask(() => {
			this.onCrash.forEach((f) => f(reason, additionalInfo));
		});
	}
	/** @param {(value: T) => any} f */
	then(f) {
		return this.promise.then(f);
	}
	/**
	 * @param {Progress<?>} p
	 * @param {(pv: number) => number} modifier
	 */
	trackProgress(p, modifier = (pv) => pv) {
		p.onProgressUpdated.push((pv) => this.setProgress(modifier(pv)));
		p.onCrash.push((r, a) => this.crash(r, a, false));
	}
	/**
	 * @template V
	 * @param {V} d
	 * @returns {T | V}
	 */
	getResultOr(d) {
		if (this.result.done) return this.result.value;
		else return d;
	}
	debug() {
		this.onProgressUpdated.push((pv) => console.log("p:", pv));
		this.onCrash.push((reason, additionalInfo) => console.error("ERROR IN PROGRESS TASK:", reason, additionalInfo));
		this.then((r) => {
			console.log("result:", r)
			if (r instanceof MediaValueHash) {
				let blob = BlobStore.get(r.valueHash);
				window.open(URL.createObjectURL(blob), '_blank');
			}
			if (r instanceof MediaValue) {
				window.open(URL.createObjectURL(r.value), '_blank');
			}
		});
	}
}
class CMCDialog {
	/**
	 * @param {string} title
	 */
	constructor(title) {
		this.parentElement = document.createElement("dialog");
		this.parentElement.setAttribute("closedby", "closerequest");
		let header = this.parentElement.appendChild(document.createElement("header"));
		header.innerHTML = `<div style="flex-grow: 1; margin: 0.75em; font-weight: bold;"></div>`;
		header.children[0].textContent = title;
		this.content = this.parentElement.appendChild(document.createElement("section"));
	}
	/**
	 * @param {string} text
	 * @param {boolean} highlighted
	 * @param {((this: this) => void) | "close" | [(this: this) => void, "close"]} callback
	 */
	appendHeaderButton(text, highlighted, callback) {
		let btn = this.parentElement.children[0].appendChild(document.createElement("button"));
		btn.classList.add("theme-btn");
		if (highlighted) btn.classList.add("theme-btn-accent");
		btn.innerText = text;
		btn.addEventListener("click", () => {
			if (callback == "close") this.close();
			else if (callback instanceof Array) callback[0].call(this), this.close();
			else callback.call(this);
		});
	}
	show() {
		document.body.appendChild(this.parentElement);
		this.parentElement.showModal();
	}
	close() {
		this.parentElement.close();
		this.parentElement.remove();
	}
}

/**
 * @interface
 * @typedef {{ on: (event: "log", callback: (event: LogEvent) => void) => void, off: (event: "log", callback: (event: LogEvent) => void) => void, writeFile: (path: string, data: Uint8Array) => Promise<void>, readFile: (path: string) => Promise<Uint8Array<?>>, deleteFile: (path: string) => Promise<void>, ffprobe: (args: string[]) => Promise<number>, exec: (args: string[]) => Promise<number> }} FFmpegInterface
 */
/**
 * @typedef {{ priority: number, loaded: Promise<void>, accessor: FFmpegInterface }} FFmpegInterfaceEntry
 */
class FFmpegAccessor {
	/** @type {FFmpegInterfaceEntry[]} */
	static INSTANCES = [];
	static loadLocalInstance() {
		var f = FFmpegWASM.create()
		f.on("log", (e) => {
			console.log(e.type, e.message)
		});
		let entry = {
			priority: 0,
			loaded: (async () => {
				while (true) {
					if (f.loaded) return;
					await new Promise((resolve) => requestAnimationFrame(resolve));
				}
			})(),
			accessor: f
		};
		this.INSTANCES.push(entry);
		return entry.loaded;
	}
	/** @returns {{ ffmpeg: FFmpegInterface, unlock: () => void }} */
	static acquire = (() => {
		/** @type {Map<FFmpegInterfaceEntry, Promise<FFmpegInterfaceEntry>>} */
		var locks = new Map();
		return async () => {
			while (FFmpegAccessor.INSTANCES.length == 0) await new Promise((resolve) => requestAnimationFrame(resolve));
			// find highest priority interface
			/** @type {FFmpegInterfaceEntry[]} */
			let candidates = this.INSTANCES.toSorted((a, b) => b.priority - a.priority);
			let ffmpeg = candidates[0];
			if (ffmpeg == undefined) {
				// wait for one to become available
				ffmpeg = await Promise.any(locks.values());
			} else {
				// wait for selected instance to become available
				await ffmpeg.loaded;
				await locks.get(ffmpeg);
			}
			// lock this instance, and return unlocker
			/** @type {() => void} */
			let resolver = () => void 0;
			locks.set(ffmpeg, new Promise((resolve) => resolver = () => {
				resolve(ffmpeg);
				locks.delete(ffmpeg);
			}));
			return { ffmpeg: ffmpeg.accessor, unlock: resolver };
		}
	})();
	/**
	 * @param {FFmpegInterface} ffmpeg
	 * @param {(time: number) => void} callback
	 * @returns {() => void} Function that removes the callback
	 */
	static addProgressCallback(ffmpeg, callback) {
		var func = (/** @type {{ message: string }} */ e) => {
			if (e.message.startsWith("frame=")) {
				var timeData = e.message.split(" ").filter((v) => v.startsWith("time="))
				if (timeData.length > 0) {
					var time = timeData[0].split("=")[1].split(":").map(Number).reduce((a, b) => (60*a)+b)
					callback(time)
				}
			}
		}
		ffmpeg.on("log", func);
		return () => ffmpeg.off("log", func);
	}
	/**
	 * @typedef {{ globalIndex: number, streamIndex: number, type: "video", width: number, height: number, framerate: number } | { globalIndex: number, streamIndex: number, type: "audio", channels: number, layout_name: string }} FFmpegStreamDef
	 * @param {Blob} blob
	 */
	static async do_probe(blob) {
		let { ffmpeg, unlock } = await this.acquire();
		// probe the file
		ffmpeg.writeFile("probe", new Uint8Array(await blob.arrayBuffer()));
		await ffmpeg.ffprobe(["-show_entries", "format=duration", "-of", "json", "probe", "-o", "probe1.txt"]);
		var duration = Number(JSON.parse(new TextDecoder().decode(await ffmpeg.readFile("probe1.txt"))).format?.duration);
		await ffmpeg.deleteFile("probe1.txt");
		if (Number.isNaN(duration)) return (unlock(), null);
		await ffmpeg.ffprobe(["-show_entries", "stream=index,codec_type,width,height,r_frame_rate,channels,channel_layout,channel_layout:stream_disposition", "-of", "json", "probe", "-o", "probe2.txt"]);
		var probe2Output = JSON.parse(new TextDecoder().decode(await ffmpeg.readFile("probe2.txt"))).streams;
		await ffmpeg.deleteFile("probe2.txt");
		await ffmpeg.deleteFile("probe");
		// Parse stream list
		/** @type {FFmpegStreamDef[]} */
		var streams = []
		/** @type {Map<string, number>} */
		var streamIndexes = new Map();
		for (let stream of probe2Output) {
			let globalIndex = Number(stream.index);
			let type = stream.codec_type;
			let streamIndex = (streamIndexes.get(type) ?? -1) + 1; streamIndexes.set(type, streamIndex);
			if (type == "video") {
				if (stream.disposition.attached_pic == 1) continue;
				let width = Number(stream.width);
				let height = Number(stream.height);
				let framerate = Math.round(Number(stream.r_frame_rate.split("/")[0]) / Number(stream.r_frame_rate.split("/")[1]));
				streams.push({ globalIndex, streamIndex, type, width, height, framerate });
			} else if (type == "audio") {
				let channels = Number(stream.channels);
				let layout_name = stream.channel_layout;
				streams.push({ globalIndex, streamIndex, type, channels, layout_name })
			} else {
				console.warn("Unknown stream type:", type)
			}
		}
		unlock();
		return { duration, streams };
	}
	/**
	 * @param {Blob} blob
	 * @param {{ type: "audio" | "video", streamIndex: number }} stream
	 * @param {(time: number) => void} onProgress
	 */
	static async do_extractOneStream(blob, stream, onProgress) {
		let { ffmpeg, unlock } = await this.acquire();
		// listen for progress events
		let removeCallback = this.addProgressCallback(ffmpeg, onProgress);
		// call ffmpeg
		await ffmpeg.writeFile("to_extract", new Uint8Array(await blob.arrayBuffer()));
		let outputFilename = `output.${{ "audio": "mp3", "video": "mp4" }[stream.type]}`;
		await ffmpeg.exec(["-i", "to_extract", "-map", `0:${stream.type[0]}:${stream.streamIndex}`, outputFilename]);
		// get file + cleanup
		let resultFile = new Blob([await ffmpeg.readFile(outputFilename)], { type: { "audio": "audio/mpeg", "video": "video/mp4" }[stream.type] });
		await ffmpeg.deleteFile("to_extract");
		await ffmpeg.deleteFile(outputFilename);
		// finish
		removeCallback();
		unlock();
		return resultFile;
	}
	/**
	 * @param {Blob[]} images
	 * @param {number} inputFramerate
	 * @param {number} outputFramerate
	 * @param {(time: number) => void} onProgress
	 */
	static async do_videoFromImages(images, inputFramerate, outputFramerate, onProgress) {
		let { ffmpeg, unlock } = await this.acquire();
		// listen for progress events
		let removeCallback = this.addProgressCallback(ffmpeg, onProgress);
		// write files
		let imageIDLen = images.length.toString().length;
		let imageFiles = images.map((v, i) => "to_combine_" + i.toString().padStart(imageIDLen, '0') + ".png");
		for (let i = 0; i < images.length; i++) await ffmpeg.writeFile(imageFiles[i], new Uint8Array(await images[i].arrayBuffer()));
		// call ffmpeg
		await ffmpeg.exec(["-framerate", inputFramerate.toString(), "-i", `to_combine_%${imageIDLen.toString().padStart(2, '0')}d.png`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", outputFramerate.toString(), "output.mp4"]);
		// get result + cleanup
		let resultFile = new Blob([await ffmpeg.readFile("output.mp4")], { type: "video/mp4" });
		for (let i = 0; i < images.length; i++) await ffmpeg.deleteFile(imageFiles[i]);
		await ffmpeg.deleteFile("output.mp4");
		// finish
		removeCallback();
		unlock();
		return resultFile;
	}
	/**
	 * @param {Blob} video
	 * @param {number} width
	 * @param {number} height
	 * @param {(time: number) => void} onProgress
	 */
	static async do_resizeVideo(video, width, height, onProgress) {
		let { ffmpeg, unlock } = await this.acquire();
		// listen for progress events
		let removeCallback = this.addProgressCallback(ffmpeg, onProgress);
		// call ffmpeg
		await ffmpeg.writeFile("to_resize.mp4", new Uint8Array(await video.arrayBuffer()));
		await ffmpeg.exec(["-i", "to_resize.mp4", "-vf", `scale=${width}:${height}`, "-c:a", "copy", "output.mp4"]);
		// get result + cleanup
		let resultFile = new Blob([await ffmpeg.readFile("output.mp4")], { type: "video/mp4" });
		await ffmpeg.deleteFile("to_resize.mp4");
		await ffmpeg.deleteFile("output.mp4");
		// finish
		removeCallback();
		unlock();
		return resultFile;
	}
}
/** @implements {FFmpegInterface} */
class ExternalFFmpegInstance {
	/** @param {URL} baseURL */
	constructor(baseURL) {
		this.baseURL = baseURL;
		/** @type {((event: LogEvent) => void)[]} */
		this.logCallbacks = [];
	}
	/** @param {string} baseURL */
	static load(baseURL) {
		let instance = new ExternalFFmpegInstance(new URL(baseURL));
		FFmpegAccessor.INSTANCES.push({
			priority: 1,
			loaded: Promise.resolve(),
			accessor: instance
		});
	}
	/**
	 * @param {string} event
	 * @param {(e: LogEvent) => void} callback
	 */
	on(event, callback) {
		this.logCallbacks.push(callback);
	}
	/**
	 * @param {string} event
	 * @param {(e: LogEvent) => void} callback
	 */
	off(event, callback) {
		if (this.logCallbacks.includes(callback)) this.logCallbacks.splice(this.logCallbacks.indexOf(callback), 1);
	}
	/**
	 * @param {string} path
	 * @param {Uint8Array<?>} data
	 */
	async writeFile(path, data) {
		let url = new URL(this.baseURL);
		url.searchParams.set("action", "write_file");
		url.searchParams.set("path", path);
		await fetch(url, {
			method: "POST",
			body: data
		});
	}
	/**
	 * @param {string} path
	 */
	async deleteFile(path) {
		let url = new URL(this.baseURL);
		url.searchParams.set("action", "delete_file");
		url.searchParams.set("path", path);
		await fetch(url, {
			method: "POST"
		});
	}
	/**
	 * @param {string} path
	 */
	async readFile(path) {
		let url = new URL(this.baseURL);
		url.searchParams.set("action", "get_file");
		url.searchParams.set("path", path);
		let response = await fetch(url, {
			method: "GET"
		});
		return await response.bytes();
	}
	/**
	 * @param {string[]} args
	 */
	async ffprobe(args) {
		let url = new URL(this.baseURL);
		url.searchParams.set("action", "ffprobe");
		let response = await fetch(url, {
			method: "POST",
			body: args.join("\n")
		});
		return response.ok ? 0 : 1;
	}
	/**
	 * @param {string[]} args
	 */
	async exec(args) {
		// Make request
		let url = new URL(this.baseURL);
		url.searchParams.set("action", "ffmpeg");
		await fetch(url, {
			method: "POST",
			body: args.join("\n")
		});
		let checkURL = new URL(this.baseURL);
		checkURL.searchParams.set("action", "get_new_logs");
		// Check for updates
		while (true) {
			await new Promise((resolve) => setTimeout(resolve, 500));
			let response = await (await fetch(checkURL)).text();
			// handle logs
			let logs = response.split("\n").slice(0, -1);
			for (let message of logs) {
				this.logCallbacks.forEach((f) => f({ type: "stderr", message: message }));
			}
			// handle status
			let procStatus = response.split("\n").at(-1);
			if (procStatus != "") {
				return Number(procStatus);
			}
		}
	}
}
class FFmpegSourceDialog extends CMCDialog {
	constructor() {
		super(`FFmpeg Sources`);
		this.appendHeaderButton("Done", false, "close");
		this.update();
	}
	update() {
		[...this.content.children].forEach((v) => v.remove());
		let hasbuiltin = false;
		let hasexternal = false;
		for (let instance of FFmpegAccessor.INSTANCES) {
			let name = "Unknown source";
			if (instance.accessor instanceof FFmpegWASM) name = "Local (very slow!)", hasbuiltin = true;
			if (instance.accessor instanceof ExternalFFmpegInstance) name = "External: " + instance.accessor.baseURL, hasexternal = true;
			// create element
			let e = this.content.appendChild(document.createElement("div"));
			e.setAttribute("style", `font-size: 0.75em; display: flex; align-items: center;`);
			e.innerHTML = `<button class="theme-btn" style="border-radius: 50%; background: #FAA;"><svg style="width: 1em;" viewBox="0 0 20 20"><path d="M 2 4 L 4 2 L 10 8 L 16 2 L 18 4 L 12 10 L 18 16 L 16 18 L 10 12 L 4 18 L 2 16 L 8 10 Z" /></svg></button><button class="theme-btn" style="border-radius: 50%; background: ${instance.priority > 0 ? "#9F9" : "#BBB"};"><svg style="width: 1em;" viewBox="0 0 20 20"><path d="M 3 11 L 10 2 L 17 11 Z" /></svg></button><div style="flex-grow: 1;"><div></div><div style="color: #F66;">[Still loading...]</div></div>`;
			e.children[0].addEventListener("click", () => { FFmpegAccessor.INSTANCES.splice(FFmpegAccessor.INSTANCES.indexOf(instance), 1); this.update(); });
			e.children[1].addEventListener("click", () => { instance.priority = instance.priority==0 ? 1 : 0; this.update(); });
			e.children[2].children[0].textContent = name;
			instance.loaded.then(() => e.children[2].children[1].remove());
		}
		if (FFmpegAccessor.INSTANCES.length == 0) {
			this.content.appendChild(document.createElement("div")).textContent = "No instances are currently loaded! Try clicking \"Load local\" below.";
			document.getElementById("ffmpeg-network-indicator")?.setAttribute("d", "M 10 2 L 2 18 L 18 18 Z M 4 17 L 10 5 L 16 17 Z M 9.5 8.5 L 10.5 8.5 L 10.5 14 L 9.5 14 Z M 10 15 A 0.5 0.5 90 0 0 10 16 A 0.5 0.5 90 0 0 10 15 Z");
		} else if (hasexternal) document.getElementById("ffmpeg-network-indicator")?.setAttribute("d", "M 10 14 A 2 2 90 0 0 10 18 A 2 2 90 0 0 10 14 Z M 7 13 A 4.243 4.243 90 0 1 13 13 L 15 11 A 7.071 7.071 90 0 0 5 11 Z M 3 9 A 9.899 9.899 90 0 1 17 9 L 19 7 A 12.728 12.728 90 0 0 1 7 Z");
		else document.getElementById("ffmpeg-network-indicator")?.setAttribute("d", "M 6 4 A 2 2 0 0 0 4 6 L 4 12 A 2 2 0 0 0 6 14 L 14 14 A 2 2 0 0 0 16 12 L 16 6 A 2 2 0 0 0 14 4 Z M 2.5 14 L 2.5 16 L 17.5 16 L 17.5 14 Z M 6 6 L 14 6 L 14 12 L 6 12 Z");
		// buttons
		if (! hasbuiltin) {
			let localbtn = document.createElement("button");
			this.content.appendChild(document.createElement("div")).appendChild(localbtn);
			localbtn.textContent = "Load local";
			localbtn.addEventListener("click", () => {
				localbtn.parentElement?.appendChild(document.createTextNode("Loading..."));
				localbtn.remove();
				FFmpegAccessor.loadLocalInstance().then(() => this.update());
			});
		}
		{
			let externbtn = document.createElement("button");
			this.content.appendChild(document.createElement("div")).appendChild(externbtn);
			externbtn.textContent = "Load external";
			externbtn.addEventListener("click", () => {
				let url = prompt("Enter the URL:");
				if (url == null) return;
				ExternalFFmpegInstance.load(url);
				this.update();
			});
		}
	}
}
FFmpegAccessor.loadLocalInstance();
