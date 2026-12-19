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
		var shift = Math.pow(2, bits - 1 - exponent);
		return Math.round(num * shift) / shift;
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
