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
	 * @param {DOMRect} containerRect
	 * @param {number} zoom
	 * @param {Point} sourcePos
	 * @param {Point} destPos
	 */
	static getPath(containerRect, zoom, sourcePos, destPos) {
		// Find path points
		let ctrlPointDist = 100 * zoom;
		let p1 = [sourcePos.x-containerRect.left, sourcePos.y-containerRect.top];
		let p2 = [sourcePos.x-containerRect.left, sourcePos.y-containerRect.top + ctrlPointDist];
		let p3 = [destPos.x-containerRect.left, destPos.y-containerRect.top - ctrlPointDist];
		let p4 = [destPos.x-containerRect.left, destPos.y-containerRect.top];
		// Generate path
		let path = `M ${p1[0]} ${p1[1]} C ${p2[0]} ${p2[1]} ${p3[0]} ${p3[1]} ${p4[0]} ${p4[1]}`;
		return path;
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
		this.element.setAttribute("d", Connection.getPath(containerRect, viewport.zoom, sourcePos, destPos));
		this.element.setAttribute("stroke-width", String(3 * viewport.zoom));
		if (this.checkValid()) {
			if (this.element.getAttribute("stroke")=="red") this.element.setAttribute("stroke", "white");
		} else {
			if (this.element.getAttribute("stroke")=="white") this.element.setAttribute("stroke", "red");
		}
	}
	checkValid() {
		if (this.sourceOp.currentState.slowSetupStatus != true || this.destOp.currentState.slowSetupStatus != true) return false;
		let srcType = this.sourceOp.currentState.outputs[this.sourceOutputIdx].type;
		let destType = this.destOp.currentState.inputTypes[this.destInputIdx];
		return srcType.equals(destType);
	}
	getValue() {
		if (this.sourceOp.currentState.slowSetupStatus != true) return null;
		let output = this.sourceOp.currentState.outputs[this.sourceOutputIdx];
		if (output.needsUpdate) return null;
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
		operator.updateElementPreviewAndInputs();
		operator.updateElementOutputs();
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
		this.onInputValueUpdated(connection.destOp);
	}
	/** @param {Connection} connection */
	removeConnection(connection) {
		if (this.connections.includes(connection)) this.connections.splice(this.connections.indexOf(connection), 1);
		connection.element.remove();
		this.onInputValueUpdated(connection.destOp);
	}
	updateViewport() {
		this.operators.forEach((v) => v.updateElementPos());
		this.connections.forEach((v) => v.updateElement(this.viewport, this.backgroundSVG.getBoundingClientRect()));
	}
	/**
	 * @param {MediaOperatorInstance<?, ?>} srcOp
	 * @param {number} srcIdx
	 * @param {MediaOperatorInstance<?, ?>} destOp
	 * @param {number} destIdx
	 * @param {boolean} force
	 */
	tryCreateConnection(srcOp, srcIdx, destOp, destIdx, force) {
		if (srcOp.currentState.slowSetupStatus != true || destOp.currentState.slowSetupStatus != true) return false;
		let srcType = srcOp.currentState.outputs[srcIdx].type;
		let destType = destOp.currentState.inputTypes[destIdx];
		if (! srcType.equals(destType)) {
			if (force) {
				// try to adapt input to this type
				destOp.tryAdapt(destIdx, srcType);
				// check again for correct type
				destType = destOp.currentState.inputTypes[destIdx];
				if (! srcType.equals(destType)) return false;
			} else return false;
		}
		// remove other connections on dest
		for (let c of [...this.connections]) {
			if (c.destOp == destOp && c.destInputIdx == destIdx) {
				if (!force) return false; // don't replace existing connection if we don't need to
				this.removeConnection(c);
			}
		}
		// create new connection
		let connection = new Connection(srcOp, srcIdx, destOp, destIdx);
		this.addConnection(connection);
		return true;
	}
	/**
	 * @param {MediaOperatorInstance<?, ?>} operator
	 */
	onOperatorConfigUpdated(operator) {
		operator.currentState = {
			config: operator.currentState.config,
			slowSetupStatus: false
		};
		operator.requestCompleteState();
	}
	/**
	 * @param {MediaOperatorInstance<?, ?>} operator
	 * @param {number} outputIdx
	 */
	onOutputValueUpdated(operator, outputIdx) {
		/** @type {Set<MediaOperatorInstance<?, ?>>} */
		let affectedOperators = new Set();
		this.connections.filter((v) => v.sourceOp == operator && v.sourceOutputIdx == outputIdx).forEach((v) => affectedOperators.add(v.destOp));
		for (let op of affectedOperators) {
			if (op.currentState.slowSetupStatus == true) op.currentState.outputs.forEach((v, i) => {
				if (v.currentValue != null && v.needsUpdate == false) {
					v.needsUpdate = true;
					queueMicrotask(() => this.onOutputValueUpdated(op, i));
				}
			});
		}
		for (let op of [operator, ...affectedOperators]) op.updateElementOutputs();
		this.updateViewport();
	}
	/**
	 * @param {MediaOperatorInstance<?, ?>} operator
	 */
	onInputValueUpdated(operator) {
		// mark all outputs as needs update
		if (operator.currentState.slowSetupStatus == true) operator.currentState.outputs.forEach((v, i) => {
			if (v.currentValue != null && v.needsUpdate == false) {
				v.needsUpdate = true;
				queueMicrotask(() => this.onOutputValueUpdated(operator, i));
			}
		});
		operator.updateElementOutputs();
	}
	/** @param {MediaOperatorInstance<?, ?>} operator */
	getActualValuesForOperatorInputs(operator) {
		if (operator.currentState.slowSetupStatus != true) return [null];
		else return operator.currentState.inputTypes.map((v, i) => this.connections.find((w) => w.destOp == operator && w.destInputIdx == i && w.checkValid())?.getValue() ?? null);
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
		let outputObj = (await operator.requestCompleteState()).outputs[outputNo];
		outputObj.currentValue = resultValueHash;
		outputObj.needsUpdate = false;
		this.onOutputValueUpdated(operator, outputNo);
	}
	// TOUCHES
	/**
	 * @param {Element | null} targetElement
	 * @returns {{ type: "none" } | { type: "operator", operator: MediaOperatorInstance<?, ?> } | { type: "input" | "output", operator: MediaOperatorInstance<?, ?>, idx: number }}
	 */
	collideElement(targetElement) {
		if (targetElement != null) {
			// Look for clicked operator
			for (let operator of this.operators) {
				for (let [idx, e] of [...operator.element.inputContainer.children].entries()) {
					if (e.contains(targetElement)) return { type: "input", operator, idx }
				}
				for (let [idx, e] of [...operator.element.outputContainer.children].entries()) {
					if (e.contains(targetElement)) return { type: "output", operator, idx }
				}
				if (operator.element.parent.contains(targetElement)) return { type: "operator", operator };
			}
		}
		return { type: "none" };
	}
	/**
	 * @param {TrackedTouch} touch
	 * @param {Element | null} targetElement
	 */
	getTouchMode(touch, targetElement) {
		let collideResult = this.collideElement(targetElement);
		if (collideResult.type == "operator") return new ClickOrMoveOperatorTouchMode(touch, collideResult.operator);
		if (collideResult.type == "input") return new DrawConnectionFromInputTouchMode(touch, collideResult.operator, collideResult.idx);
		if (collideResult.type == "output") return new DrawConnectionFromOutputTouchMode(touch, collideResult.operator, collideResult.idx);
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
					let target = touchList[i].target;
					var touch = new TrackedTouch(this, rel(touchList[i].clientX, touchList[i].clientY), target instanceof Element ? target : null, touchID)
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
			let target = e.target;
			this.touches.push(new TrackedTouch(this, rel(e.clientX, e.clientY), target instanceof Element ? target : null, 0));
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
	 * @param {Element | null} targetElement
	 * @param {Point} initialPos
	 * @param {number} id
	 */
	constructor(app, initialPos, targetElement, id) {
		this.app = app
		this.x = initialPos.x
		this.y = initialPos.y
		this.id = id
		this.mode = app.getTouchMode(this, targetElement)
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
	/** @param {TrackedTouch} touch */
	constructor(touch) {
		super(touch);
	}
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
class ClickOrMoveOperatorTouchMode extends TouchMode {
	/**
	 * @param {TrackedTouch} touch
	 * @param {MediaOperatorInstance<?, ?>} operator
	 */
	constructor(touch, operator) {
		super(touch);
		this.operator = operator;
		this.movement = 0;
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		let dx = newX - previousX;
		let dy = newY - previousY;
		this.movement += Math.hypot(dx, dy);
		// move operator
		this.operator.pos.x += dx/this.touch.app.viewport.zoom;
		this.operator.pos.y += dy/this.touch.app.viewport.zoom;
		this.touch.app.updateViewport();
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {
		if (this.movement < 5 && this.operator.currentState.slowSetupStatus == true) {
			// Clicked on operator - open dialog
			let dialog = this.operator.operator.dialog(this.operator, this.operator.currentState.fullConfig);
			dialog.show();
		}
	}
	toString() {
		return `ClickOrMoveOperatorTouchMode {}`
	}
}
class DrawConnectionFromOutputTouchMode extends TouchMode {
	/**
	 * @param {TrackedTouch} touch
	 * @param {MediaOperatorInstance<?, ?>} operator
	 * @param {number} outputIdx
	 */
	constructor(touch, operator, outputIdx) {
		super(touch);
		this.operator = operator;
		this.outputIdx = outputIdx;
		this.startPos = { x: this.touch.x, y: this.touch.y };
		this.displayElement = document.createElementNS("http://www.w3.org/2000/svg", "path");
		this.displayElement.setAttribute("fill", "none");
		this.displayElement.setAttribute("stroke", "white");
		this.displayElement.setAttribute("stroke-linecap", "round");
		this.displayElement.setAttribute("stroke-width", String(3 * this.touch.app.viewport.zoom));
		this.touch.app.backgroundSVG.appendChild(this.displayElement);
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		this.displayElement.setAttribute("d", Connection.getPath(
			document.body.getBoundingClientRect(),
			this.touch.app.viewport.zoom,
			this.startPos,
			{ x: newX, y: newY }
		));
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {
		this.displayElement.remove();
		// Attempt to finish connection
		let box = this.touch.app.backgroundSVG.getBoundingClientRect();
		let targetElement = document.elementFromPoint(previousX+box.left, previousY+box.top);
		let targetObj = this.touch.app.collideElement(targetElement);
		if (targetObj.type == "input") {
			// finish connection
			this.touch.app.tryCreateConnection(this.operator, this.outputIdx, targetObj.operator, targetObj.idx, true);
		}
		if (targetObj.type == "operator" && targetObj.operator.currentState.slowSetupStatus == true && this.operator.currentState.slowSetupStatus == true) {
			// look for correctly typed inputs
			for (let i = 0; i < targetObj.operator.currentState.inputTypes.length; i++) {
				let worked = this.touch.app.tryCreateConnection(this.operator, this.outputIdx, targetObj.operator, i, false);
				if (worked) break;
			}
			// attempt to adapt operator to new input
			targetObj.operator.tryAdapt(null, this.operator.currentState.outputs[this.outputIdx].type);
			// check again for correctly typed inputs
			for (let i = 0; i < targetObj.operator.currentState.inputTypes.length; i++) {
				let worked = this.touch.app.tryCreateConnection(this.operator, this.outputIdx, targetObj.operator, i, false);
				if (worked) break;
			}
		}
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onCancel(previousX, previousY) {
		this.displayElement.remove();
	}
	toString() {
		return `DrawConnectionFromOutputTouchMode {}`
	}
}
class DrawConnectionFromInputTouchMode extends TouchMode {
	/**
	 * @param {TrackedTouch} touch
	 * @param {MediaOperatorInstance<?, ?>} operator
	 * @param {number} inputIdx
	 */
	constructor(touch, operator, inputIdx) {
		super(touch);
		this.operator = operator;
		this.inputIdx = inputIdx;
		[...this.touch.app.connections].filter((v) => v.destOp == operator && v.destInputIdx == inputIdx).forEach((v) => this.touch.app.removeConnection(v));
		this.startPos = { x: this.touch.x, y: this.touch.y };
		this.displayElement = document.createElementNS("http://www.w3.org/2000/svg", "path");
		this.displayElement.setAttribute("fill", "none");
		this.displayElement.setAttribute("stroke", "white");
		this.displayElement.setAttribute("stroke-linecap", "round");
		this.displayElement.setAttribute("stroke-width", String(3 * this.touch.app.viewport.zoom));
		this.touch.app.backgroundSVG.appendChild(this.displayElement);
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 * @param {number} newX
	 * @param {number} newY
	 */
	onMove(previousX, previousY, newX, newY) {
		this.displayElement.setAttribute("d", Connection.getPath(
			document.body.getBoundingClientRect(),
			this.touch.app.viewport.zoom,
			{ x: newX, y: newY },
			this.startPos
		));
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onEnd(previousX, previousY) {
		this.displayElement.remove();
		// Attempt to finish connection
		let box = this.touch.app.backgroundSVG.getBoundingClientRect();
		let targetElement = document.elementFromPoint(previousX+box.left, previousY+box.top);
		let targetObj = this.touch.app.collideElement(targetElement);
		if (targetObj.type == "output") {
			// finish connection
			this.touch.app.tryCreateConnection(targetObj.operator, targetObj.idx, this.operator, this.inputIdx, true);
		}
		if (targetObj.type == "operator" && targetObj.operator.currentState.slowSetupStatus == true && this.operator.currentState.slowSetupStatus == true) {
			// look for correctly typed inputs
			for (let i = 0; i < targetObj.operator.currentState.inputTypes.length; i++) {
				let worked = this.touch.app.tryCreateConnection(targetObj.operator, i, this.operator, this.inputIdx, false);
				if (worked) break;
			}
		}
	}
	/**
	 * @param {number} previousX
	 * @param {number} previousY
	 */
	onCancel(previousX, previousY) {
		this.displayElement.remove();
	}
	toString() {
		return `DrawConnectionFromInputTouchMode {}`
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
	/**
	 * @param {OffscreenCanvas} value
	 * @param {HTMLCanvasElement} canvas
	 */
	async drawPreviewImage(value, canvas) {
		canvas.width = value.width;
		canvas.height = value.height;
		let ctx = canvas.getContext('2d');
		if (ctx == null) throw new Error("missing context");
		ctx.drawImage(value, 0, 0);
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
	tryAdapt: (config, setupResult, input, newType) => ({ config, setupResult }),
	configEquals: (a, b) => a.fileHash == b.fileHash,
	makePreviewElement: (config) => {
		let e = document.createElement("div");
		e.innerHTML = `<h4>Image</h4><p></p>`;
		e.children[1].textContent = config.file.name;
		return e;
	},
	dialog: OpEditDialog.createProvider((element, currentConfig) => {
		// Build content
		element.appendChild(document.createElement("p")).innerText = "This operator cannot be edited... yet!";
		// New config provider
		return () => ({ file: currentConfig.file });
	})
}
/** @type {MediaOperatorDefinition<{ r: number, g: number, b: number, a: number | null, width: number, height: number }, { outType: ImageMediaType }>} */
let mo_blank_image = {
	defaultConfig: () => ({ r: 0, g: 0, b: 0, a: null, width: 1920, height: 1080 }),
	slowSetup: async (config) => {
		let type = new ImageMediaType(config.a == null ? "RGB" : "RGBA", config.width, config.height);
		return { outType: type };
	},
	getInputs: (config) => [],
	getOutputs: (config) => [
		/** @type {MediaOperatorDefinedOutput<OffscreenCanvas>} */({
			type: config.outType,
			id: `${config.outType.mode} ${config.outType.width} ${config.outType.height}`,
			exec: (inputs) => {
				// generate image
				let newCanvas = new OffscreenCanvas(config.width, config.height);
				let ctx = newCanvas.getContext('2d');
				if (ctx == null) return Progress.instacrash("missing ctx", newCanvas);
				ctx.fillStyle = `rgb(${config.r} ${config.g} ${config.b} / ${100 * (config.a ?? 255) / 255}%)`;
				ctx.fillRect(0, 0, config.width, config.height);
				// finish
				let outputValue = new MediaValue(config.outType, newCanvas);
				return Progress.instant(outputValue);
			}
		})
	],
	tryAdapt: (config, setupResult, input, newType) => ({ config, setupResult }),
	configEquals: (a, b) => a.r == b.r && a.g == b.g && a.b == b.b && a.a == b.a && a.width == b.width && a.height == b.height,
	makePreviewElement: (config) => {
		let e = document.createElement("div");
		e.innerHTML = `<h4>Blank Image</h4><p>Color: ${Utils.colorRGBToHex(config)}</p>${config.a == null ? `` : `<p>Opacity: ${config.a} (${Math.round(100*config.a/255)}%)</p>`}<p>Size: ${config.width}x${config.height}</p>`;
		return e;
	},
	dialog: OpEditDialog.createProvider((element, currentConfig) => {
		// Build content
		element.appendChild(document.createElement("h4")).innerText = "Image Color:";
		let colorInput = element.appendChild(document.createElement("input"));
			colorInput.setAttribute("type", "color");
			colorInput.value = Utils.colorRGBToHex(currentConfig);
		let t = element.appendChild(document.createElement("div"));
			let transparencyCheckbox = t.appendChild(document.createElement("input"));
				transparencyCheckbox.setAttribute("type", "checkbox");
				transparencyCheckbox.checked = currentConfig.a != null;
				// when checked or unchecked:
				transparencyCheckbox.addEventListener("input", () => {
					if (transparencyCheckbox.checked) {
						transparencyValue.disabled = false;
					} else {
						transparencyValue.disabled = true;
					}
				});
			t.appendChild(document.createTextNode(" Transparency: "));
			let transparencyValue = t.appendChild(document.createElement("input"));
				transparencyValue.setAttribute("type", "number");
				transparencyValue.setAttribute("min", "0");
				transparencyValue.setAttribute("max", "255");
				transparencyValue.setAttribute("step", "1");
				transparencyValue.valueAsNumber = currentConfig.a ?? 255;
				if (currentConfig.a == null) transparencyValue.disabled = true;
		element.appendChild(document.createElement("h4")).innerText = "Output Size:";
		let w = element.appendChild(document.createElement("div"));
			w.appendChild(document.createTextNode("Width: "));
			let widthInput = w.appendChild(document.createElement("input"));
				widthInput.setAttribute("type", "number");
				widthInput.setAttribute("min", "1");
				widthInput.setAttribute("step", "1");
				widthInput.valueAsNumber = currentConfig.width;
		let h = element.appendChild(document.createElement("div"));
			h.appendChild(document.createTextNode("Height: "));
			let heightInput = h.appendChild(document.createElement("input"));
				heightInput.setAttribute("type", "number");
				heightInput.setAttribute("min", "1");
				heightInput.setAttribute("step", "1");
				heightInput.valueAsNumber = currentConfig.height;
		// New config provider
		return () => ({
			...Utils.colorHexToRGB(colorInput.value),
			a: transparencyCheckbox.checked ? clamp(transparencyValue.valueAsNumber, 0, 255) : null,
			width: clamp(widthInput.valueAsNumber, 1),
			height: clamp(heightInput.valueAsNumber, 1)
		});
	})
}
/** @type {MediaOperatorDefinition<{ inType: ImageMediaType, width: number, height: number }, {}>} */
let mo_resize = {
	defaultConfig: () => ({ inType: new ImageMediaType("RGBA", 500, 500), width: 1920, height: 1080 }),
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
	tryAdapt: (config, setupResult, input, newType) => newType instanceof ImageMediaType ? { config: { inType: newType, width: config.width, height: config.height }, setupResult } : { config, setupResult },
	configEquals: (a, b) => a.inType.equals(b.inType) && a.width == b.width && a.height == b.height,
	makePreviewElement: (config) => {
		let e = document.createElement("div");
		e.innerHTML = `<h4>Resize</h4><p>to ${config.width}x${config.height}</p>`;
		return e;
	},
	dialog: OpEditDialog.createProvider((element, currentConfig) => {
		// Build content
		element.appendChild(document.createElement("h4")).innerText = "New Size:";
		let w = element.appendChild(document.createElement("div"));
			w.appendChild(document.createTextNode("Width: "));
			let widthInput = w.appendChild(document.createElement("input"));
				widthInput.setAttribute("type", "number");
				widthInput.setAttribute("min", "1");
				widthInput.setAttribute("step", "1");
				widthInput.valueAsNumber = currentConfig.width;
		let h = element.appendChild(document.createElement("div"));
			h.appendChild(document.createTextNode("Height: "));
			let heightInput = h.appendChild(document.createElement("input"));
				heightInput.setAttribute("type", "number");
				heightInput.setAttribute("min", "1");
				heightInput.setAttribute("step", "1");
				heightInput.valueAsNumber = currentConfig.height;
		// New config provider
		return () => ({
			inType: currentConfig.inType,
			width: clamp(widthInput.valueAsNumber, 1),
			height: clamp(heightInput.valueAsNumber, 1)
		});
	})
}

// main script (TEST!)

let app = new MediaCreatorApp();
app.addMouseEventListeners();

(function f() { requestAnimationFrame(f) })(); // So APPARENTLY... if there's nothing in the JS work queue, Chrome will just -forget- to convert canvases to blobs? So okay then. Here's some more work, Google Chrome. I hope you're happy.

let op1 = new MediaOperatorInstance(app, { x: 0, y: 0 }, mo_raw_image);
app.addOperator(op1);

app.addOperator(new MediaOperatorInstance(app, { x: 500, y: -100 }, mo_blank_image));

{
	let op2 = new MediaOperatorInstance(app, { x: 100, y: 500 }, mo_resize);
	op2.currentState.config.inType.width = 854;
	op2.currentState.config.inType.height = 480;
	op2.currentState.config.width = 100;
	op2.currentState.config.height = 1000;
	app.addOperator(op2);

	{
		let op2b = new MediaOperatorInstance(app, { x: 600, y: 450 }, mo_resize);
		op2b.currentState.config.inType.width = 854;
		op2b.currentState.config.inType.height = 480;
		op2b.currentState.config.width = 100;
		op2b.currentState.config.height = 1000;
		app.addOperator(op2b);
	}

	// let c = new Connection(op1, 0, op2, 0);
	// app.addConnection(c);

	{
		let op3 = new MediaOperatorInstance(app, { x: 250, y: 800 }, mo_resize);
		op3.currentState.config.inType.width = 100;
		op3.currentState.config.inType.height = 1000;
		op3.currentState.config.width = 500;
		op3.currentState.config.height = 500;
		app.addOperator(op3);

		// let c = new Connection(op2, 0, op3, 0);
		// app.addConnection(c);
	}
}

(() => {
	let e = document.createElement("input");
	e.setAttribute("type", "file");
	document.querySelector("footer")?.appendChild(e);
	e.addEventListener("input", () => {
		let file = e.files?.[0];
		if (file == undefined) return console.error("missing file");
		// set for op
		op1.currentState.config.file = file;
		app.onOperatorConfigUpdated(op1);
	});
})();
