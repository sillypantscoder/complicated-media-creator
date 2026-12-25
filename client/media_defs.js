class MediaType {
	/** @returns {string} */
	getFileExtension() { throw new Error(`Cannot get file extension of base media type`); }
	/**
	 * @param {Blob} value
	 * @param {HTMLCanvasElement} canvas
	 */
	async drawPreviewImage(value, canvas) {}
	/**
	 * @param {Blob} value
	 * @param {HTMLElement} element
	 */
	async displayInDialog(value, element) {}
	getAppearance() {
		return {
			color: "#800",
			whiteText: true,
			text: "ERROR"
		};
	}
	/** @param {MediaType} other */
	equals(other) {
		return false;
	}
	/** @returns {JSONValue} */
	toJSON() {
		throw new Error(`Cannot save base media type to JSON`);
	}
	/**
	 * @param {JSONValue} data
	 * @returns {MediaType}
	 */
	static fromJSON(data) {
		throw new Error(`Cannot save base media type to JSON`);
	}
}
/** @template {MediaType} T */
class MediaValueHash {
	/**
	 * @param {T} type
	 * @param {string} valueHash
	 */
	constructor(type, valueHash) {
		this.type = type;
		this.valueHash = valueHash;
	}
	/** @param {MediaValueHash<any>} other */
	equals(other) {
		return this.type.equals(other.type) && this.valueHash == other.valueHash;
	}
	async getParsedValue() {
		let blob = BlobStore.get(this.valueHash);
		return new MediaValue(this.type, blob);
	}
	/**
	 * @template {MediaType} T
	 * @param {T} type
	 * @param {Blob} blob
	 * @returns {Promise<MediaValueHash<T>>}
	 */
	static async createFromBlob(type, blob) {
		let hash = await BlobStore.save(blob);
		return new MediaValueHash(type, hash);
	}
}
/** @template {MediaType} T */
class MediaValue {
	/**
	 * @param {T} type
	 * @param {Blob} value
	 */
	constructor(type, value) {
		this.type = type;
		this.value = value;
	}
	async saveAndHash() {
		let hash = await BlobStore.save(this.value);
		return new MediaValueHash(this.type, hash);
	}
	/**
	 * @template {MediaType} U
	 * @param {U} targetType
	 * @returns {MediaValue<U>}
	 */
	cast(targetType) {
		//@ts-ignore
		if (this.type.equals(targetType)) return this;
		throw new Error(`Invalid media type cast! Expected ${JSON.stringify(targetType.getAppearance().text)} but got ${JSON.stringify(this.type.getAppearance().text)}`);
	}
	/** @param {MediaValue<any>} other */
	async equals(other) {
		if (! this.type.equals(other.type)) return false;
		let hash1 = this.saveAndHash();
		let hash2 = other.saveAndHash();
		return (await hash1).valueHash == (await hash2).valueHash;
	}
}


/** @template {MediaType[]} T */
class OperatorInputConfig {
	/** @param {MediaCreatorApp} app */
	constructor(app) {
		this.app = app;
	}
	/**
	 * @param {MediaCreatorApp} app
	 * @returns {OperatorInputConfig<T>}
	 */
	duplicate(app) { throw new Error(`Cannot duplicate base input configuration`); }
	/** @returns {{ [K in keyof T]: T[K] }} */
	getInputTypes() { throw new Error(`Cannot get inputs of base input configuration`); }
	/**
	 * @param {MediaValue<?>[]} inputs
	 * @returns {{ [K in keyof T]: MediaValue<T[K]> }}
	 */
	parseInputs(inputs) { throw new Error(`Cannot parse inputs with base input configuration`); }
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" } | { type: "accept", index: number } | { type: "insertInput", index: number }}
	 */
	tryAttachAnywhere(inputsConnected, targetType) { throw new Error(`Cannot attach input to base input configuration`); }
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {number} targetIdx
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" | "accept" } | { type: "insertInput", index: number }}
	 */
	tryAttachHere(inputsConnected, targetIdx, targetType) { throw new Error(`Cannot attach input to base input configuration`); }
	/**
	 * @param {number} targetIdx
	 * @returns {{ type: "ignore" } | { type: "removeInput", index: number }}
	 */
	afterDetach(targetIdx) { throw new Error(`Cannot detach input from base input configuration`); }
	/** @returns {JSONValue} */
	toJSON() { throw new Error(`Cannot save base input configuration`); }
	/** @param {JSONValue} data */
	fromJSON(data) { throw new Error(`Cannot load base input configuration`); }
}
/** @extends {OperatorInputConfig<[]>} */
class NoInputConfig extends OperatorInputConfig {
	/** @param {MediaCreatorApp} app */
	constructor(app) {
		super(app);
	}
	/**
	 * @param {MediaCreatorApp} app
	 * @returns {NoInputConfig}
	 */
	duplicate(app) { return new NoInputConfig(app); }
	/** @returns {[]} */
	getInputTypes() { return []; }
	/**
	 * @param {MediaValue<?>[]} inputs
	 * @returns {[]}
	 */
	parseInputs(inputs) { return []; }
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" } | { type: "accept", index: number } | { type: "insertInput", index: number }}
	 */
	tryAttachAnywhere(inputsConnected, targetType) { return { type: "fail" }; }
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {number} targetIdx
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" | "accept" } | { type: "insertInput", index: number }}
	 */
	tryAttachHere(inputsConnected, targetIdx, targetType) { return { type: "fail" }; }
	/**
	 * @param {number} targetIdx
	 * @returns {{ type: "ignore" } | { type: "removeInput", index: number }}
	 */
	afterDetach(targetIdx) { return { type: "ignore" }; }
	/** @returns {null} */
	toJSON() {
		return null;
	}
	/** @param {JSONValue} data */
	fromJSON(data) {}
}
/**
 * @template {MediaType[]} T
 * @extends {OperatorInputConfig<T>}
 */
class ExactSequenceInputConfig extends OperatorInputConfig {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {{ [K in keyof T]: { type: T[K], matcher: (type: T[K]) => boolean } }} inputs
	 */
	constructor(app, inputs) {
		super(app);
		this.inputs = inputs;
	}
	/**
	 * @param {MediaCreatorApp} app
	 * @returns {ExactSequenceInputConfig<T>}
	 */
	// @ts-ignore
	duplicate(app) { return new ExactSequenceInputConfig(app, this.inputs.map((v) => ({ type: v.type, matcher: v.matcher }))); }
	/** @returns {T} */
	getInputTypes() {
		// @ts-ignore
		return this.inputs.map((v) => v.type);
	}
	/**
	 * @param {MediaValue<?>[]} inputs
	 * @returns {{ [K in keyof T]: MediaValue<T[K]>; }}
	 */
	parseInputs(inputs) {
		// @ts-ignore
		return inputs.map((v, i) => {
			let t = v.cast(this.inputs[i].type);
			return t;
		});
	}
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" } | { type: "accept", index: number } | { type: "insertInput", index: number }}
	 */
	tryAttachAnywhere(inputsConnected, targetType) {
		// find best place to attach
		/** @type {null | { index: number, needsAdapt: boolean, needsReplace: boolean }} */
		let bestResult = null;
		/** @param {null | { index: number, needsAdapt: boolean, needsReplace: boolean }} result */
		function getScore(result) { return result == null ? -1 : ((result.needsAdapt ? 1 : 0) + (result.needsReplace ? 2 : 0)); }
		for (let i = this.inputs.length-1; i >= 0; i--) {
			// check whether adapting is necessary
			if (this.inputs[i].type.equals(targetType)) {
				let r = { index: i, needsAdapt: false, needsReplace: inputsConnected[i] };
				if (getScore(r) > getScore(bestResult)) bestResult = r;
			} else if (this.inputs[i].type.constructor == targetType.constructor && this.inputs[i].matcher(targetType)) {
				let r = { index: i, needsAdapt: true, needsReplace: inputsConnected[i] };
				if (getScore(r) > getScore(bestResult)) bestResult = r;
			}
		}
		if (bestResult == null) return { type: "fail" };
		else return { type: "accept", index: bestResult.index }
	}
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {number} targetIdx
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" | "accept" } | { type: "insertInput", index: number }}
	 */
	tryAttachHere(inputsConnected, targetIdx, targetType) {
		// check to see if this input can accept this type
		let isValid = this.inputs[targetIdx].type.constructor == targetType.constructor && this.inputs[targetIdx].matcher(targetType);
		if (isValid) {
			this.inputs[targetIdx].type = targetType;
			return { type: "accept" };
		} else return { type: "fail" };
	}
	/**
	 * @param {number} targetIdx
	 * @returns {{ type: "ignore" } | { type: "removeInput", index: number }}
	 */
	afterDetach(targetIdx) {
		return { type: "ignore" };
	}
	/** @returns {{ type: string, typeConfig: JSONValue }[]} */
	toJSON() {
		return this.inputs.map((v) => {
			return { type: this.app.getTypeIDOfMediaType(v.type) ?? die("Can't save media type"), typeConfig: v.type.toJSON() };
		});
	}
	/** @param {JSONValue} data */
	fromJSON(data) {
		if (! (data instanceof Array)) die("Not a list: " + JSON.stringify(data));
		data.forEach((v, i) => {
			let data = Utils.obj(v, ["type", "typeConfig"]);
			let typeClass = this.app.media_type_ids.get(String(data.type)) ?? die("Can't find media type with id: " + JSON.stringify(data.type));
			let type = typeClass.fromJSON(data.typeConfig);
			this.inputs[i].type = type;
		});
	}
}
/**
 * @template {MediaType} T
 * @extends {OperatorInputConfig<T[]>}
 */
class SimilarArrayInputConfig extends OperatorInputConfig {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {T[]} initialTypes
	 * @param {(newType: MediaType) => newType is T} typeMatcher
	 * @param {(previousTypes: T[], newType: T) => boolean} valueMatcher
	 */
	constructor(app, initialTypes, typeMatcher, valueMatcher) {
		super(app);
		this.types = initialTypes;
		this.typeMatcher = typeMatcher;
		this.valueMatcher = valueMatcher;
	}
	/**
	 * @param {MediaCreatorApp} app
	 * @returns {SimilarArrayInputConfig<T>}
	 */
	duplicate(app) { return new SimilarArrayInputConfig(app, [...this.types], this.typeMatcher, this.valueMatcher); }
	/** @returns {T[]} */
	getInputTypes() { return this.types; }
	/**
	 * @param {MediaValue<?>[]} inputs
	 * @returns {MediaValue<T>[]}
	 */
	parseInputs(inputs) {
		return inputs.map((v, i) => {
			let t = v.cast(this.types[i]);
			return t;
		});
	}
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" } | { type: "accept", index: number } | { type: "insertInput", index: number }}
	 */
	tryAttachAnywhere(inputsConnected, targetType) {
		if (this.typeMatcher(targetType)) {
			// attempt to add to the list
			if (this.valueMatcher([...this.types], targetType)) {
				this.types.push(targetType);
				return { type: "insertInput", index: this.types.length-1 };
			}
		}
		return { type: "fail" };
	}
	/**
	 * @param {boolean[]} inputsConnected
	 * @param {number} targetIdx
	 * @param {MediaType} targetType
	 * @returns {{ type: "fail" | "accept" } | { type: "insertInput", index: number }}
	 */
	tryAttachHere(inputsConnected, targetIdx, targetType) {
		if (this.typeMatcher(targetType)) {
			// attempt to set type here
			let otherTypes = [...this.types.filter((v, i) => i != targetIdx)];
			if (this.valueMatcher(otherTypes, targetType)) {
				this.types[targetIdx] = targetType;
				return { type: "accept" };
			}
		}
		return { type: "fail" };
	}
	/**
	 * @param {number} targetIdx
	 * @returns {{ type: "ignore" } | { type: "removeInput", index: number }}
	 */
	afterDetach(targetIdx) {
		if (this.types.length <= 1) return { type: "ignore" };
		this.types.splice(targetIdx, 1);
		return { type: "removeInput", index: targetIdx };
	}
	/** @returns {{ type: string, typeConfig: JSONValue }[]} */
	toJSON() {
		return this.types.map((v) => {
			return { type: this.app.getTypeIDOfMediaType(v) ?? die("Can't save media type"), typeConfig: v.toJSON() };
		});
	}
	/** @param {JSONValue} data */
	fromJSON(data) {
		if (! (data instanceof Array)) die("Not a list: " + JSON.stringify(data));
		this.types = [];
		data.forEach((v, i) => {
			let data = Utils.obj(v, ["type", "typeConfig"]);
			let typeClass = this.app.media_type_ids.get(String(data.type)) ?? die("Can't find media type with id: " + JSON.stringify(data.type));
			let type = typeClass.fromJSON(data.typeConfig);
			if (! this.typeMatcher(type)) die("Wrong media type in SimilarArrayInputConfig: " + JSON.stringify(v));
			this.types.push(type);
		});
	}
}


/**
 * @template {MediaType} T
 * @template {MediaType[]} I Parsed input type
 * @typedef {{ type: T, exec: (inputs: { [K in keyof I]: MediaValue<I[K]> }) => Progress<Blob> }} MediaOperatorDefinedOutput
 */
/**
 * @template {MediaType} T
 * @template {MediaType[]} I Parsed input type
 * @typedef {MediaOperatorDefinedOutput<T, I> & { currentValue: null | MediaValueHash<T>, needsUpdate: boolean }} MediaOperatorInstancedOutput
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @template {MediaType[]} I Operator input types
 * @typedef {{ inputConfig: OperatorInputConfig<I>, setup: (config: T, inputTypes: I) => V, getOutputs: (config: T & V, inputTypes: I) => MediaOperatorDefinedOutput<?, I>[], configEquals: (a: T & V, b: T & V) => boolean, customAdapters: ((config: JSONValue, inputTypes: MediaType[], newIdx: number | null, newType: MediaType) => (null | { operator: MediaOperatorDefinition<?, ?, ?>, config: Object, inputConfig: JSONValue }))[], makePreviewElement: (config: T & V) => HTMLElement, dialog: (op: MediaOperatorInstance<T, V, I>, currentConfig: T & V) => CMCDialog }} MediaOperatorDefinition
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @template {MediaType[]} I Operator input types
 * @typedef {{ config: T, inputs: OperatorInputConfig<I>, slowSetupStatus: true, rawSetupResult: V, fullConfig: T & V, outputs: (MediaOperatorDefinedOutput<?, I> & { currentValue: MediaValueHash<?> | null, needsUpdate: boolean })[] }} CompleteMOIState
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @template {MediaType[]} I Operator input types
 */
class MediaOperatorInstance {
	/**
	 * @param {MediaCreatorApp} app
	 * @param {{ x: number, y: number }} pos
	 * @param {MediaOperatorDefinition<T, V, I>} operator
	 * @param {T} initialConfig
	 */
	constructor(app, pos, operator, initialConfig) {
		this.app = app;
		this.pos = { x: Math.round(pos.x), y: Math.round(pos.y) };
		this.operator = operator;
		this.element = MediaOperatorInstance.createElement();
		// setup current state
		let rawSetupResult = operator.setup(initialConfig, operator.inputConfig.getInputTypes());
		let fullConfig = Object.assign({}, initialConfig, rawSetupResult);
		/** @type {{ config: T, inputs: OperatorInputConfig<I>, rawSetupResult: V, fullConfig: T & V, outputs: MediaOperatorInstancedOutput<?, I>[] }} */
		this.currentState = {
			config: initialConfig,
			inputs: operator.inputConfig.duplicate(app),
			rawSetupResult,
			fullConfig,
			outputs: this.operator.getOutputs(fullConfig, operator.inputConfig.getInputTypes()).map((v) => Object.assign(v, { currentValue: null, needsUpdate: true }))
		};
		this.updateElementPreviewAndInputs();
		this.updateElementOutputs();
	}
	/**
	 * @param {T} config
	 * @param {JSONValue} inputConfig
	 */
	setCurrentState(config, inputConfig) {
		this.currentState.inputs.fromJSON(inputConfig);
		this.setCurrentStateWithRawSetupResult(config, this.operator.setup(config, this.currentState.inputs.getInputTypes()));
	}
	/**
	 * @param {T} config
	 * @param {V} rawSetupResult
	 */
	setCurrentStateWithRawSetupResult(config, rawSetupResult) {
		let fullConfig = Object.assign({}, config, rawSetupResult);
		this.currentState = {
			config,
			inputs: this.currentState.inputs,
			rawSetupResult,
			fullConfig,
			outputs: this.operator.getOutputs(fullConfig, this.currentState.inputs.getInputTypes()).map((v, i) => {
				let currentValue = this.currentState.outputs[i]?.currentValue ?? null;
				return Object.assign(v, { currentValue, needsUpdate: true });
			})
		};
		this.updateElementPreviewAndInputs();
		this.updateElementOutputs();
		this.app.updateViewport();
	}
	static createElement() {
		let parent = document.createElement("div");
		parent.classList.add("operator");
		let inputContainer = parent.appendChild(document.createElement("div"));
		inputContainer.classList.add("inputContainer");
		let mainContainer = parent.appendChild(document.createElement("div"));
		mainContainer.classList.add("mainContainer");
		let outputContainer = parent.appendChild(document.createElement("div"));
		outputContainer.classList.add("outputContainer");
		return { parent, inputContainer, mainContainer, outputContainer };
	}
	updateElementPos() {
		if (this.app.viewport.zoom == 1) this.element.parent.style.transform = ``;
		else this.element.parent.style.transform = `scale(${this.app.viewport.zoom})`;
		let box = this.element.parent.getBoundingClientRect();
		let centerPos = this.app.viewport.stagePosToScreenPos(this.pos);
		this.element.parent.style.left = `${centerPos.x - (box.width / 20000000)}px`;
		this.element.parent.style.top = `${centerPos.y - (box.height / 20000000)}px`;
	}
	updateElementPreviewAndInputs() {
		// preview
		[...this.element.mainContainer.children].forEach((v) => v.remove());
		this.element.mainContainer.appendChild(this.operator.makePreviewElement(this.currentState.fullConfig));
		// inputs
		[...this.element.inputContainer.children].forEach((v) => v.remove());
		for (let input of this.currentState.inputs.getInputTypes()) {
			// make element for this input
			let a = input.getAppearance();
			let e = this.element.inputContainer.appendChild(document.createElement("div"));
			e.setAttribute("style", `border-top-left-radius: 0.5em; border-top-right-radius: 0.5em; background: ${a.color}; color: ${a.whiteText ? "white" : "black"};`);
			e.textContent = a.text;
		}
	}
	updateElementOutputs() {
		// outputs
		let canGenerateOutputs = ! this.app.getActualValuesForOperatorInputs(this).includes(null);
		[...this.element.outputContainer.children].forEach((v) => v.remove());
		for (let [idx, output] of this.currentState.outputs.entries()) {
			// make element for this output
			let a = output.type.getAppearance();
			let e = this.element.outputContainer.appendChild(document.createElement("div"));
			e.innerHTML = `<div style="background: ${a.color}; color: ${a.whiteText ? "white" : "black"}; padding: 0.5em; text-align: center;"></div><div style="border-bottom-left-radius: 0.5em; border-bottom-right-radius: 0.5em; background: color-mix(in srgb, ${a.color}, black); padding: 0.25em; display: flex; flex-direction: row; justify-content: space-evenly; align-items: center;"><button class="theme-btn"></button><canvas width="1" height="1" style="margin: 0.25em; height: 1.5em; width: auto;"></canvas><span><button class="theme-btn" style="display: block; margin-top: 0.125em; margin-bottom: 0; padding: 0.125em; width: 1em; height: 1em; line-height: 0;"><svg viewBox="0 0 10 10"><path d="M 1 2 L 2 1 L 5 4 L 8 1 L 9 2 L 6 5 L 9 8 L 8 9 L 5 6 L 2 9 L 1 8 L 4 5 Z" /></svg></button><button class="theme-btn" style="margin-bottom: 0.125em; padding: 0.125em; width: 1em; height: 1em; line-height: 0;"><svg viewBox="0 0 10 10"><path d="M 1 4 L 1 1 L 4 1 L 4 2 L 2 2 L 2 4 Z M 6 1 L 9 1 L 9 4 L 8 4 L 8 2 L 6 2 Z M 9 6 L 9 9 L 6 9 L 6 8 L 8 8 L 8 6 Z M 4 9 L 1 9 L 1 6 L 2 6 L 2 8 L 4 8 Z" /></svg></button></span></div>`;
			e.children[0].textContent = a.text;
			// recalc button
			let willGenerateThisOutput = this.app.hasTaskWhere((t) => t instanceof UpdateOutputValueTask, (t) => t.operator == this && t.outputNo == idx);
			let currentlyGeneratingThisOutput = this.app.currentTask != null && this.app.currentTask.task instanceof UpdateOutputValueTask && this.app.currentTask.task.operator == this && this.app.currentTask.task.outputNo == idx;
			let canGenerateThisOutput = canGenerateOutputs && !willGenerateThisOutput;
			{
				let recalcButtonBackground = canGenerateThisOutput ? (output.needsUpdate ? "#BBF" : "#EEE") : (willGenerateThisOutput ? "#FF4" : "#AAA");
				let recalcButtonAccent =     canGenerateThisOutput ? (output.needsUpdate ? "#22F" : "#004") : (willGenerateThisOutput ? "#050" : "#999");
				let barID = String(Math.random()).substring(2);
				e.children[1].children[0].setAttribute("style", `background: ${recalcButtonBackground};`);
				e.children[1].children[0].innerHTML = `<svg style="width: 1.5em;" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="${recalcButtonAccent}" /><g>${currentlyGeneratingThisOutput?`<animateTransform attributeName="transform" type="rotate" from="0 10 10" to="360 10 10" dur="3s" repeatCount="indefinite"></animateTransform>`:``}<rect x="8.5" y="1" width="3" height="18" fill="${recalcButtonAccent}" id="bar${barID}" /><use href="#bar${barID}" style="transform-origin: center; transform: rotate(45deg);" /><use href="#bar${barID}" style="transform-origin: center; transform: rotate(90deg);" /><use href="#bar${barID}" style="transform-origin: center; transform: rotate(135deg);" /></g><path d="M 8 6 L 8 14 L 13 10 Z" fill="${recalcButtonBackground}" /></svg>`
			}
			if (canGenerateThisOutput) e.children[1].children[0].addEventListener("click", () => this.app.requestTask(new UpdateOutputValueTask(this.app, this, idx)));
			else e.children[1].children[0].setAttribute("disabled", "true");
			// output
			let outputValue = output.currentValue;
			if (outputValue != null) {
				// display
				let previewImg = e.children[1].children[1];
				outputValue.getParsedValue().then((v) => {
					if (previewImg instanceof HTMLCanvasElement) {
						v.type.drawPreviewImage(v.value, previewImg);
					}
					// open popup button
					previewImg.nextElementSibling?.lastChild?.addEventListener("click", () => {
						let d = new MediaValueDisplayDialog(v);
						d.show();
					});
				});
				// x button
				e.children[1].children[2].children[0].addEventListener("click", () => {
					// Remove output value
					output.currentValue = null;
					output.needsUpdate = true;
					// Update
					this.app.onOutputValueUpdated(this, idx);
				});
				// needs update icon
				if (output.needsUpdate) {
					let icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
					icon.setAttribute("style", `width: 1.5em; height: 1.5em;`);
					icon.setAttribute("viewBox", "0 0 40 40");
					icon.innerHTML = `<path d="M 20 4 L 4 36 L 36 36 Z M 8 34 L 20 10 L 32 34 Z M 19 17 L 21 17 L 21 28 L 19 28 Z M 20 30 A 1 1 0 0 0 20 32 A 1 1 0 0 0 20 30 Z" fill="#F80" />`;
					e.children[1].children[0].insertAdjacentElement("afterend", icon);
				}
			} else {
				e.children[1].children[1].remove();
				e.children[1].children[1].remove();
			}
		}
	}
	getTitle() {
		return this.element.mainContainer.querySelector("h4")?.innerText ?? this.app.operator_serializers.find((v) => v.operator == this.operator)?.id ?? "(?)";
	}
	createPalettePreviewElement() {
		[...this.element.outputContainer.children].forEach((v) => {
			v.children[0].setAttribute("style", v.children[0].getAttribute("style") + ` border-bottom-left-radius: 0.5em; border-bottom-right-radius: 0.5em;`);
			v.children[1].remove();
		});
		return this.element.parent;
	}
	/**
	 * @param {MediaValueHash<?>[]} inputs
	 * @param {number} outputIdx
	 * @returns {Progress<MediaValueHash<?>>}
	 */
	getOutputValue(inputs, outputIdx) { let p = new Progress(); (async () => {
		// get output
		let output = this.currentState.outputs[outputIdx];
		// setup compound progress
		let outputRelativeTime = 10;
		let outputTime = outputRelativeTime / (outputRelativeTime + inputs.length);
		let miscTime = 1 / (outputRelativeTime + inputs.length);
		// dereference all inputs
		/** @type {MediaValue<?>[]} */
		let inputValues = [];
		for (let input of inputs) {
			inputValues.push(await input.getParsedValue());
			p.setProgress(miscTime * inputValues.length);
		}
		// parse all inputs
		let parsedInputsObject = this.currentState.inputs.parseInputs(inputValues);
		// compute output value
		let outputValue = output.exec(parsedInputsObject);
		p.trackProgress(outputValue, (pv) => (1 - outputTime) + (outputTime * pv));
		outputValue.then((value) => new MediaValue(output.type, value).saveAndHash().then((v) => p.setResult(v)));
	})(); return p; }
	/**
	 * @param {MediaType} newType
	 * @returns {false | number}
	 */
	tryAttachAnywhere(newType) {
		// Attach anywhere
		let inputsConnected = this.currentState.inputs.getInputTypes().map((v, i) => this.app.connections.some((w) => w.destOp == this && w.destInputIdx == i));
		let result = this.currentState.inputs.tryAttachAnywhere(inputsConnected, newType);
		if (result.type == "accept") return result.index;
		if (result.type == "insertInput") {
			// shift all succeeding inputs over by 1
			this.app.connections.filter((v) => v.destOp == this && v.destInputIdx >= result.index).forEach((v) => {
				v.destInputIdx += 1;
			});
			return result.index;
		}
		return false; // result.type == "fail"
	}
	/**
	 * @param {number} input
	 * @param {MediaType} newType
	 * @returns {boolean}
	 */
	tryAttachHere(input, newType) {
		// Attach at specific input
		let inputsConnected = this.currentState.inputs.getInputTypes().map((v, i) => this.app.connections.some((w) => w.destOp == this && w.destInputIdx == i));
		let result = this.currentState.inputs.tryAttachHere(inputsConnected, input, newType);
		if (result.type == "accept") return true;
		if (result.type == "insertInput") {
			// shift all succeeding inputs over by 1
			this.app.connections.filter((v) => v.destOp == this && v.destInputIdx >= result.index).forEach((v) => {
				v.destInputIdx += 1;
			});
			return true;
		}
		return false; // result.type == "fail"
	}
	/** @returns {JSONValue} */
	save() {
		/** @type {OperatorSerializer<T, V> | undefined} */
		let serializer = undefined;
		for (let s of this.app.operator_serializers) {
			if (s.operator == this.operator) serializer = s;
		}
		if (serializer == undefined) throw new Error("Operator cannot be serialized!");
		// Serialize!
		let type = serializer.id;
		let pos = Object.assign({}, this.pos);
		let inputConfig = this.currentState.inputs.toJSON();
		let config = structuredClone(serializer.serializeConfig(this.currentState.config));
		/** @type {{ i: number, value: string, needsUpdate: boolean }[]} */
		let outputs = [];
		for (let [i, o] of this.currentState.outputs.entries()) {
			if (o.currentValue != null) {
				outputs.push({ i, value: o.currentValue.valueHash, needsUpdate: o.needsUpdate });
			}
		}
		return { type, pos, inputConfig, config, outputs };
	}
	/**
	 * @param {MediaCreatorApp} app
	 * @param {JSONValue} data
	 * @returns {MediaOperatorInstance<?, ?, ?>}
	 */
	static load(app, data) {
		let loaded = Utils.obj(data, ["type", "pos", "inputConfig", "config", "outputs"]);
		let serializer = app.operator_serializers.find((v) => v.id == loaded.type) ?? die("Unknown operator type: " + JSON.stringify(loaded.type));
		let pos = Utils.obj(loaded.pos, ["x", "y"]);
		let loadedPos = { x: typeof pos.x == "number" ? pos.x : die("X position must be a number"), y: typeof pos.y == "number" ? pos.y : die("Y position must be a number") };
		let loadedOutputs = loaded.outputs instanceof Array ? loaded.outputs
			.map((v) => Utils.obj(v, ["i", "value", "needsUpdate"]))
			.map((v, i) => ({
				i: typeof v.i == "number" ? v.i : die(`Output ${i} index must be a number`),
				value: typeof v.value == "string" ? v.value : die(`Output ${i} value hash must be a string`),
				needsUpdate: typeof v.needsUpdate == "boolean" ? v.needsUpdate : die(`Output ${i} needs update flag must be a boolean`)
			}))
		: die("Outputs must be an array");
		return this.loadFromSerializer(app, serializer, loadedPos, loaded.inputConfig, loaded.config, loadedOutputs);
	}
	/**
	 * @template {Object} T
	 * @template {Object} V
	 * @param {MediaCreatorApp} app
	 * @param {OperatorSerializer<T, V>} serializer
	 * @param {Point} pos
	 * @param {JSONValue} inputConfig
	 * @param {JSONValue} config
	 * @param {{ i: number, value: string, needsUpdate: boolean }[]} outputs
	 * @returns {MediaOperatorInstance<T, V, ?>}
	 */
	static loadFromSerializer(app, serializer, pos, inputConfig, config, outputs) {
		let parsedConfig = serializer.deserializeConfig(config);
		let operator = new MediaOperatorInstance(app, pos, serializer.operator, parsedConfig);
		operator.setCurrentState(parsedConfig, inputConfig);
		// load inputs
		outputs.forEach((o) => {
			let output = operator.currentState.outputs[o.i];
			output.currentValue = new MediaValueHash(output.type, o.value);
			output.needsUpdate = o.needsUpdate;
		});
		operator.updateElementPreviewAndInputs();
		operator.updateElementOutputs();
		return operator;
	}
}

/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 */
class OpEditDialog extends CMCDialog {
	/**
	 * @param {MediaOperatorInstance<T, V, ?>} operator
	 * @param {T & V} currentConfig
	 */
	constructor(operator, currentConfig) {
		super(`Edit "${operator.getTitle()}"`);
		this.appendHeaderButton("Close", false, "close");
		this.appendHeaderButton("Save", true, [this.doSave, "close"]);
		this.operator = operator;
		this.currentConfig = currentConfig;
		/** @type {() => T} */
		this.getNewConfig = () => Object.assign({}, currentConfig);
	}
	doSave() {
		this.operator.setCurrentState(this.getNewConfig(), this.operator.currentState.inputs.toJSON());
		this.operator.app.afterAction();
	}
	/**
	 * @template {Object} T Saved config type
	 * @template {Object} V Generated config type
	 * @param {(element: HTMLElement, currentConfig: T & V) => (() => T)} buildFunc
	 */
	static createProvider(buildFunc) {
		return (/** @type {MediaOperatorInstance<T, V, ?>} */ operator, /** @type {T & V} */ currentConfig) => {
			let dialog = new OpEditDialog(operator, currentConfig);
			dialog.getNewConfig = buildFunc(dialog.content, currentConfig);
			return dialog;
		};
	}
}
class MediaValueDisplayDialog extends CMCDialog {
	/**
	 * @param {MediaValue<?>} value
	 */
	constructor(value) {
		super(`Preview`);
		this.appendHeaderButton("Download", false, this.download);
		this.appendHeaderButton("Done", true, "close");
		this.value = value;
		// setup content
		this.content.setAttribute("style", "display: flex;");
		this.value.type.displayInDialog(value.value, this.content);
	}
	download() {
		this.value.saveAndHash().then((v) => {
			let blob = BlobStore.get(v.valueHash);
			let url = URL.createObjectURL(blob);
			let a = document.createElement("a");
			a.href = url;
			a.download = "output." + v.type.getFileExtension();
			a.click();
		});
	}
}

/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @typedef {{ id: string, operator: MediaOperatorDefinition<T, V, ?>, serializeConfig: (config: T) => JSONValue, deserializeConfig: (data: JSONValue) => T }} OperatorSerializer
 */
