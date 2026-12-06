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
class Connection {
	/**
	 * @param {MediaOperatorInstance<?, ?>} sourceOp
	 * @param {number} sourceOutputIdx
	 * @param {MediaOperatorInstance<?, ?>} destOp
	 * @param {number} destInputIdx
	 */
	constructor(sourceOp, sourceOutputIdx, destOp, destInputIdx) {
		this.sourceOp = sourceOp;
		this.sourceOutputIdx = sourceOutputIdx;
		this.destOp = destOp;
		this.destInputIdx = destInputIdx;
		this.element = document.createElementNS("http://www.w3.org/2000/svg", "path");
		this.element.setAttribute("fill", "none");
		this.element.setAttribute("stroke", "white");
		this.element.setAttribute("stroke-linecap", "round");
	}
	/**
	 * @param {Viewport} viewport
	 * @param {DOMRect} containerRect
	 */
	updateElement(viewport, containerRect) {
		let sourcePosRect = (this.sourceOp.element.outputContainer.children[this.sourceOutputIdx] ?? this.sourceOp.element.outputContainer).getBoundingClientRect();
		let sourcePos = { x: sourcePosRect.left+(sourcePosRect.width/2), y: sourcePosRect.bottom };
		let destPosRect = (this.destOp.element.inputContainer.children[this.destInputIdx] ?? this.destOp.element.inputContainer).getBoundingClientRect();
		let destPos = { x: destPosRect.left+(destPosRect.width/2), y: destPosRect.top };
		// Find path points
		let ctrlPointDist = 100 * viewport.zoom;
		let p1 = [sourcePos.x-containerRect.left, sourcePos.y-containerRect.top];
		let p2 = [sourcePos.x-containerRect.left, sourcePos.y-containerRect.top + ctrlPointDist];
		let p3 = [destPos.x-containerRect.left, destPos.y-containerRect.top - ctrlPointDist];
		let p4 = [destPos.x-containerRect.left, destPos.y-containerRect.top];
		// Generate path
		let path = `M ${p1[0]} ${p1[1]} C ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]} ${p4[0]} ${p4[1]}`;
		this.element.setAttribute("d", path);
		this.element.setAttribute("stroke-width", String(3 * viewport.zoom));
	}
	getValue() {
		if (this.sourceOp.currentState.slowSetupStatus != true) return null;
		let output = this.sourceOp.currentState.outputs[this.sourceOutputIdx];
		return output.currentValue;
	}
}
class MediaCreatorApp {
	constructor() {
		this.viewport = new Viewport();
		/** @type {TrackedTouch[]} */
		this.touches = [];
		this.backgroundSVG = document.body.querySelector("#canvasBackgroundSVG") ?? (() => {
			console.error("MISSING BACKGROUND SVG");
			return document.createElementNS("http://www.w3.org/2000/svg", "svg")
		})();
		// Project:
		/** @type {MediaOperatorInstance<?, ?>[]} */
		this.operators = [];
		/** @type {Connection[]} */
		this.connections = [];
		this.currentTask = null;
	}
	/** @param {MediaOperatorInstance<?, ?>} operator */
	addOperator(operator) {
		this.operators.push(operator);
		document.body.querySelector("#mainContainer")?.appendChild(operator.element.parent);
		operator.updateElementPos();
		operator.requestCompleteState();
	}
	/** @param {MediaOperatorInstance<?, ?>} operator */
	removeOperator(operator) {
		if (this.operators.includes(operator)) this.operators.splice(this.operators.indexOf(operator), 1);
		operator.element.parent.remove();
	}
	/** @param {Connection} connection */
	addConnection(connection) {
		this.connections.push(connection);
		this.backgroundSVG.appendChild(connection.element);
		connection.updateElement(this.viewport, this.backgroundSVG.getBoundingClientRect());
	}
	/** @param {Connection} connection */
	removeConnection(connection) {
		if (this.connections.includes(connection)) this.connections.splice(this.connections.indexOf(connection), 1);
		connection.element.remove();
	}
	updateViewport() {
		this.operators.forEach((v) => v.updateElementPos());
		this.connections.forEach((v) => v.updateElement(this.viewport, this.backgroundSVG.getBoundingClientRect()));
	}
	/** @param {MediaOperatorInstance<?, ?>} operator */
	getActualValuesForOperatorInputs(operator) {
		if (operator.currentState.slowSetupStatus != true) return [null];
		else return operator.currentState.inputTypes.map((v, i) => this.connections.find((w) => w.destOp == operator && w.destInputIdx == i)?.getValue() ?? null);
	}
	/**
	 * @param {MediaOperatorInstance<?, ?>} operator
	 * @param {number} outputNo
	 */
	async requestTaskUpdateOutputValue(operator, outputNo) {
		// Get values and ensure there are no nulls
		let values = this.getActualValuesForOperatorInputs(operator);
		/** @type {MediaValueHash<?>[]} */
		let validValues = [];
		for (let value of values) {
			if (value == null) throw new Error("can't update output value because not all inputs are available");
			else validValues.push(value);
		}
		// Evaluate operator
		let p = operator.getOutputValue(validValues, outputNo);
		let resultValueHash = await p.promise;
		// Save newly created value & update DOM
		(await operator.requestCompleteState()).outputs[outputNo].currentValue = resultValueHash;
		operator.updateElementPreviewAndInputsAndOutputs();
		operator.updateElementPos();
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
	 * @param {"RGB" | "RGBA" | "L"} mode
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
		return value.convertToBlob({ type: "image/png" }).then((v) => (console.warn("encoding PNG took", Date.now()-d, "ms"), v));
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
		/** @type {"RGB" | "RGBA" | "L"} */
		let mode = "RGBA"; // :/
		let width = image.naturalWidth;
		let height = image.naturalHeight;
		return { type: new ImageMediaType(mode, width, height), image };
	}
}

/** @type {MediaOperatorDefinition<{ file: File }, { fileHash: string, imageType: ImageMediaType }>} */
let mo_raw_image = {
	defaultConfig: () => ({ file: new File([], "ERROR_MISSING_FILE.png") }),
	slowSetup: async (config) => {
		// get hash
		let hash = BlobStore.save(config.file);
		// load image
		let url = URL.createObjectURL(config.file);
		let image = new Image();
		image.src = url;
		await new Promise((resolve) => image.addEventListener("load", resolve, { once: true }));
		URL.revokeObjectURL(url);
		// get image type
		let type = new ImageMediaType("RGBA", image.naturalWidth, image.naturalHeight);
		// finish
		return { fileHash: await hash, imageType: type };
	},
	getInputs: (config) => [],
	getOutputs: (config) => [
		/** @type {MediaOperatorDefinedOutput<OffscreenCanvas>} */({
			type: config.imageType,
			id: config.fileHash,
			exec: (inputs) => {
				// start progress
				let p = new Progress();
				(async () => {
					// dereference config hash
					let hashObj = new MediaValueHash(config.imageType, config.fileHash);
					return await hashObj.getParsedValue();
				})().then((v) => p.setResult(v));
				return p;
			}
		})
	],
	configEquals: (a, b) => a.fileHash == b.fileHash,
	makePreviewElement: (config) => {
		let e = document.createElement("div");
		e.innerHTML = `<h4>Image</h4><p></p>`;
		e.children[1].textContent = config.file.name;
		return e;
	}
}
/** @type {MediaOperatorDefinition<{ inType: ImageMediaType, width: number, height: number }, {}>} */
let mo_resize = {
	defaultConfig: () => ({ inType: new ImageMediaType("RGBA", 500, 500), width: 500, height: 500 }),
	slowSetup: async (config) => ({}),
	getInputs: (config) => [config.inType],
	getOutputs: (config) => [
		/** @type {MediaOperatorDefinedOutput<OffscreenCanvas>} */({
			type: new ImageMediaType(config.inType.mode, config.width, config.height),
			id: `${config.inType.mode} ${config.inType.width} ${config.inType.height} -> ${config.width} ${config.height}`,
			exec: (inputs) => {
				let inputCanvas = inputs[0].cast(config.inType)
				// resize the image
				let newCanvas = new OffscreenCanvas(config.width, config.height);
				let ctx = newCanvas.getContext('2d');
				if (ctx == null) return Progress.instacrash("missing ctx", newCanvas);
				ctx.drawImage(inputCanvas.value, 0, 0, config.width, config.height);
				// finish
				let outputValue = new MediaValue(new ImageMediaType(config.inType.mode, config.width, config.height), newCanvas);
				return Progress.instant(outputValue);
			}
		})
	],
	configEquals: (a, b) => a.inType.equals(b.inType) && a.width == b.width && a.height == b.height,
	makePreviewElement: (config) => {
		let e = document.createElement("div");
		e.innerHTML = `<h4>Resize</h4><p>to ${config.width}x${config.height}</p>`;
		return e;
	}
}

// main script (TEST!)

let app = new MediaCreatorApp();
app.addMouseEventListeners();

let op1 = new MediaOperatorInstance(app, { x: 0, y: 0 }, mo_raw_image);
app.addOperator(op1);

let op2 = new MediaOperatorInstance(app, { x: 100, y: 500 }, mo_resize);
op2.currentState.config.inType.width = 854;
op2.currentState.config.inType.height = 480;
op2.currentState.config.width = 300;
op2.currentState.config.height = 1000;
app.addOperator(op2);

let c = new Connection(op1, 0, op2, 0);
app.addConnection(c);

(() => {
	let e = document.createElement("input");
	e.setAttribute("type", "file");
	document.querySelector("footer")?.appendChild(e);
	e.addEventListener("input", () => {
		let file = e.files?.[0];
		if (file == undefined) return console.error("missing file");
		// set for op
		op1.currentState = {
			config: { file },
			slowSetupStatus: false
		};
		op1.requestCompleteState();
	});
})();
