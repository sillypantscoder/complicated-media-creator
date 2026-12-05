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
		/** @type {TrackedTouch[]} */
		this.touches = [];
		// Project:
		/** @type {MediaOperatorInstance<?, ?>[]} */
		this.operators = [];
		this.connections = [];
		this.currentTask = null;
	}
	/** @param {MediaOperatorInstance<?, ?>} operator */
	addOperator(operator) {
		this.operators.push(operator);
		operator.updateElementPreviewAndInputsAndOutputs();
		document.body.querySelector("#mainContainer")?.appendChild(operator.element.parent);
		operator.updateElementPos();
	}
	/** @param {MediaOperatorInstance<?, ?>} operator */
	removeOperator(operator) {
		if (this.operators.includes(operator)) this.operators.splice(this.operators.indexOf(operator), 1);
		operator.element.parent.remove();
	}
	updateViewport() {
		this.operators.forEach((v) => v.updateElementPos());
	}
	/**
	 * @param {MediaOperatorInstance<?, ?>} operator
	 * @param {number} outputNo
	 */
	requestTask(operator, outputNo) {
		console.log(operator, outputNo);
		// For testing purposes only:
		(async () => {
			// @ts-ignore
			let p = operator.getOutputValue([window.temp1], outputNo);
			p.debug();
			let resultValueHash = await p.promise;
			operator.currentOutputs[outputNo] = resultValueHash;
			operator.updateElementPreviewAndInputsAndOutputs();
			operator.updateElementPos();
		})();
	}
	// TOUCHES
	/** @param {TrackedTouch} touch */
	getTouchMode(touch) {
		return new PanTouchMode(touch);
	}
	addMouseEventListeners() {
		// Get main element
		var mainContainer = document.querySelector("#mainContainer")
		if (mainContainer == null) throw new Error("Main container is missing!")
		if (! (mainContainer instanceof HTMLElement)) throw new Error("Main container is not HTML!")
		// Function to get relative position
		let rel = ((mainContainer) => (/** @type {number} */ x, /** @type {number} */ y) => ({
			x: x - mainContainer.getBoundingClientRect().left,
			y: y - mainContainer.getBoundingClientRect().top
		}))(mainContainer)
		// Helper function to add and remove touches so the new list matches the provided list
		/** @param {TouchList} touchList */
		const handleTouchList = (touchList) => {
			// Check for new or updated touches
			for (var i = 0; i < touchList.length; i++) {
				// See if we already have this touch
				var touchID = touchList[i].identifier
				var idx = this.touches.findIndex((v) => v.id == touchID)
				if (idx == -1) {
					// New touch!
					var touch = new TrackedTouch(this, rel(touchList[i].clientX, touchList[i].clientY), touchID)
					this.touches.push(touch);
				} else {
					// Update existing touch!
					this.touches[idx].updatePos(rel(touchList[i].clientX, touchList[i].clientY))
				}
			}
			// Check for old touches
			for (let t of [...this.touches]) {
				if (! [...touchList].some((v) => v.identifier == t.id)) {
					// Touch is no longer in provided list
					t.remove()
				}
			}
		};
		// Mouse Listeners
		mainContainer.addEventListener("mousedown", (e) => {
			this.touches.filter((v) => v.id == 0).forEach((v) => v.cancel());
			this.touches.push(new TrackedTouch(this, rel(e.clientX, e.clientY), 0));
		});
		mainContainer.addEventListener("mousemove", (e) => {
			if (e.buttons > 0) {
				let pos = rel(e.clientX, e.clientY);
				this.touches.filter((v) => v.id == 0).forEach((v) => v.updatePos(pos));
			}
		});
		mainContainer.addEventListener("mouseup", (e) => {
			this.touches.filter((v) => v.id == 0).forEach((v) => v.remove());
			e.preventDefault();
		});
		mainContainer.addEventListener("contextmenu", (e) => {
			this.touches.filter((v) => v.id == 0).forEach((v) => v.cancel());
		});
		mainContainer.addEventListener("wheel", (e) => {
			this.viewport.zoomView(rel(e.clientX, e.clientY), Math.pow(2, e.deltaY / -500));
			this.updateViewport();
		});
		// Touch Listeners
		let anyTouchEventHandler = (/** @type {TouchEvent} */ e) => { e.preventDefault(); handleTouchList(e.touches); return false; }
		mainContainer.addEventListener("touchstart", anyTouchEventHandler, true);
		mainContainer.addEventListener("touchmove", anyTouchEventHandler, true);
		mainContainer.addEventListener("touchcancel", anyTouchEventHandler, true);
		mainContainer.addEventListener("touchend", anyTouchEventHandler, true);
	}
}
class TrackedTouch {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {Point} initialPos
	 * @param {number} id
	 */
	constructor(app, initialPos, id) {
		this.app = app
		this.x = initialPos.x
		this.y = initialPos.y
		this.id = id
		this.mode = app.getTouchMode(this)
	}
	/**
	 * @param {Point} newPos
	 */
	updatePos(newPos) {
		if (newPos.x == this.x || newPos.y == this.y) return;
		this.mode.onMove(this.x, this.y, newPos.x, newPos.y)
		this.x = newPos.x
		this.y = newPos.y
	}
	remove() {
		this.mode.onEnd(this.x, this.y)
		this.app.touches.splice(this.app.touches.indexOf(this), 1)
	}
	cancel() {
		this.mode.onCancel(this.x, this.y)
		this.app.touches.splice(this.app.touches.indexOf(this), 1)
	}
	toString() {
		return `TrackedTouch { x: ${this.x}; y: ${this.y}; mode: ${this.mode.toString()} }`
	}
}
class TouchMode {
	/** @param {TrackedTouch} touch */
	constructor(touch) {
		this.touch = touch
	}
	/**
	 * @param {Viewport} viewport
	 * @param {CanvasRenderingContext2D} canvas
	 */
	render(viewport, canvas) {}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onCancel(previousX, previousY) {}
	toString() {
		return `TouchMode { broken }`
	}
}
class PanTouchMode extends TouchMode {
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		var previousPos = {
			x: avg(this.touch.app.touches.map((v) => v.x)),
			y: avg(this.touch.app.touches.map((v) => v.y))
		}
		var previousZoom = avg(this.touch.app.touches.map((v) => dist(v, previousPos)))
		var target = this.touch
		var newPos = {
			x: avg(this.touch.app.touches.map((v) => (v == target ? newX : v.x))),
			y: avg(this.touch.app.touches.map((v) => (v == target ? newY : v.y)))
		}
		var newZoom = avg(this.touch.app.touches.map((v) => dist(v == target ? {x:newX,y:newY} : v, newPos)))
		var zoom = newZoom / previousZoom
		if (previousZoom == 0 || newZoom == 0) zoom = 1
		var viewport = this.touch.app.viewport;
		viewport.x += newPos.x - previousPos.x;
		viewport.y += newPos.y - previousPos.y;
		viewport.zoomView(newPos, zoom);
		this.touch.app.updateViewport();
	}
	toString() {
		return `PanTouchMode {}`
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
		let d = Date.now()
		return value.convertToBlob({ type: "image/png" }).then((v) => (console.warn("end", Date.now()-d), v));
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
app.addMouseEventListeners();

let op = new MediaOperatorInstance(app, { x: 0, y: 0 }, mo_resize);
op.config.inType.width = 854;
op.config.inType.height = 480;
op.config.width = 1920;
op.config.height = 1080;
app.addOperator(op);

(() => {
	let e = document.createElement("input");
	e.setAttribute("type", "file");
	document.querySelector("footer")?.appendChild(e);
	e.addEventListener("input", () => {
		let file = e.files?.[0];
		if (file == undefined) return console.error("missing file");
		// attempt to parse as image
		(async (blob) => {
			let type = (await ImageMediaType.fromBlob(blob)).type;
			let value = await MediaValueHash.createFromBlob(type, blob);
			// @ts-ignore
			window.temp1 = value;
		})(file);
	});
})();
