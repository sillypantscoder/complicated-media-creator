class Viewport {
	constructor() {
		this.x = 0;
		this.y = 0;
		this.zoom = 1;
	}
	/**
	 * @param {Point} pos
	 */
	screenPosToStagePos(pos) {
		var realPos = { x: (pos.x - this.x) / this.zoom, y: (pos.y - this.y) / this.zoom }
		return realPos
	}
	/**
	 * @param {Point} pos
	 */
	stagePosToScreenPos(pos) {
		var realPos = { x: (pos.x * this.zoom) + this.x, y: (pos.y * this.zoom) + this.y }
		return realPos
	}
	/**
	 * @param {Point} origin
	 * @param {number} amount
	 */
	zoomView(origin, amount) {
		this.x += ((this.x - origin.x) * amount) + (origin.x - this.x)
		this.y += ((this.y - origin.y) * amount) + (origin.y - this.y)
		this.zoom *= amount
	}
}
class MediaCreatorApp {
	constructor() {
		this.viewport = new Viewport();
		this.operators = [];
		this.connections = [];
		this.currentTask = null;
	}
	/**
	 * @param {MediaOperatorInstance<?, ?>} operator
	 * @param {number} outputNo
	 */
	requestTask(operator, outputNo) {
		console.log(operator, outputNo);
	}
}


// the module

/** @extends {MediaType<OffscreenCanvas>} */
class ImageMediaType extends MediaType {
	/**
	 * @param {"rgb" | "rgba" | "l"} mode
	 * @param {number} width
	 * @param {number} height
	 */
	constructor(mode, width, height) {
		super();
		this.mode = mode;
		this.width = width;
		this.height = height;
	}
	/** @param {Blob} blob */
	async parse(blob) {
		let url = URL.createObjectURL(blob);
		let image = new Image();
		image.src = url;
		await new Promise((resolve) => image.addEventListener("load", resolve, { once: true }));
		URL.revokeObjectURL(url);
		// draw to canvas
		let canvas = new OffscreenCanvas(this.width, this.height);
		let ctx = canvas.getContext('2d');
		if (ctx != null) ctx.drawImage(image, 0, 0);
		return canvas;
	}
	/** @param {OffscreenCanvas} value */
	async save(value) {
		return value.convertToBlob({ type: "image/png" });
	}
	getAppearance() {
		return {
			color: "#FF0",
			whiteText: false,
			text: `${this.mode} ${this.width}x${this.height}`
		};
	}
	/** @param {MediaType<?>} other */
	equals(other) {
		if (other instanceof ImageMediaType) {
			if (this.mode != other.mode) return false;
			if (this.width != other.width) return false;
			if (this.height != other.height) return false;
			return true;
		} else return false;
	}
	// /**
	//  * @param {OffscreenCanvas} a
	//  * @param {OffscreenCanvas} b
	//  */
	// valuesEqual(a, b) {
	// 	if (a.width != b.width || a.height != b.height) return false;
	// 	let ctxA = a.getContext('2d');
	// 	let ctxB = b.getContext('2d');
	// 	if (ctxA == null || ctxB == null) return false;
	// 	let arrayA = ctxA.getImageData(0, 0, a.width, a.height).data;
	// 	let arrayB = ctxB.getImageData(0, 0, b.width, b.height).data;
	// 	if (arrayA.length != arrayB.length) return false;
	// 	for (let i = 0; i < arrayA.length; i++) {
	// 		if (arrayA[i] != arrayB[i]) return false;
	// 	}
	// 	return true;
	// }
	/** @param {Blob} blob */
	static async fromBlob(blob) {
		let url = URL.createObjectURL(blob);
		let image = new Image();
		image.src = url;
		await new Promise((resolve) => image.addEventListener("load", resolve, { once: true }));
		URL.revokeObjectURL(url);
		// inspect loaded image
		/** @type {"rgb" | "rgba" | "l"} */
		let mode = "rgba"; // :/
		let width = image.naturalWidth;
		let height = image.naturalHeight;
		return { type: new ImageMediaType(mode, width, height), image };
	}
}
/** @type {MediaOperatorDefinition<{ inType: ImageMediaType, width: number, height: number }, MediaValue<OffscreenCanvas>>} */
let mo_resize = {
	defaultConfig: () => ({ inType: new ImageMediaType("rgba", 500, 500), width: 500, height: 500 }),
	makePreviewElement: (config) => {
		let e = document.createElement("div");
		e.innerHTML = `<h4>Resize</h4><p>to ${config.width}x${config.height}</p>`;
		return e;
	},
	getInputs: (config) => [config.inType],
	getOutputs: (config) => [{ type: new ImageMediaType(config.inType.mode, config.width, config.height), timeWeight: 0 }],
	execMain: (config, inputs) => {
		let inputCanvas = inputs[0].cast(config.inType)
		// start
		let p = new Progress();
		(async () => {
			// resize the image
			let newCanvas = new OffscreenCanvas(config.width, config.height);
			let ctx = newCanvas.getContext('2d');
			if (ctx == null) return p.crash("missing ctx", newCanvas);
			ctx.drawImage(inputCanvas.value, 0, 0, config.width, config.height);
			// finish
			p.setProgress(1);
			return new MediaValue(new ImageMediaType(config.inType.mode, config.width, config.height), newCanvas);
		})().then((v) => p.setResult(v));
		return p;
	},
	execOutput: (mainResult, output) => {
		if (output == 0) return Progress.instant(mainResult);
		else throw new RangeError("cannot get output " + output);
	},
	configEquals: (a, b) => a.inType.equals(b.inType) && a.width == b.width && a.height == b.height,
	mainResultEquals: (a, b) => a.equals(b)
}

// main script (TEST!)

let app = new MediaCreatorApp();
let op = new MediaOperatorInstance(app, { x: 0, y: 0 }, mo_resize);
(() => {
	let e = document.createElement("input");
	e.setAttribute("type", "file");
	document.body.appendChild(e);
	e.addEventListener("input", () => {
		let file = e.files?.[0];
		if (file == undefined) return console.error("missing file");
		// attempt to parse as image
		(async (blob) => {
			let type = (await ImageMediaType.fromBlob(blob)).type;
			console.log("type", type);
			let value = await MediaValueHash.createFromBlob(type, blob);
			console.log("value", value);
		})(file);
	});
})();

op.updateElementPreviewAndInputsAndOutputs();
document.body.appendChild(op.element.parent);
