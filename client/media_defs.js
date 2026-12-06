/** @template T */
class MediaType {
	/**
	 * @param {Blob} blob
	 * @returns {Promise<T>}
	 */
	async parse(blob) {
		throw new Error(`Cannot parse values with base media type`);
	}
	/**
	 * @param {T} value
	 * @returns {Promise<Blob>}
	 */
	async save(value) {
		throw new Error(`Cannot save values with base media type`);
	}
	/**
	 * @param {T} value
	 * @returns {Promise<Blob>}
	 */
	async previewImageBlob(value) {
		return this.save(value);
	}
	getAppearance() {
		return {
			color: "#800",
			whiteText: true,
			text: "ERROR"
		};
	}
	/** @param {MediaType<?>} other */
	equals(other) {
		return false;
	}
}
/** @template T */
class MediaValueHash {
	/**
	 * @param {MediaType<T>} type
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
		let value = await this.type.parse(blob);
		return new MediaValue(this.type, value);
	}
	/**
	 * @template T
	 * @param {MediaType<T>} type
	 * @param {Blob} blob
	 * @returns {Promise<MediaValueHash<T>>}
	 */
	static async createFromBlob(type, blob) {
		let hash = await BlobStore.save(blob);
		return new MediaValueHash(type, hash);
	}
}
/** @template T */
class MediaValue {
	/**
	 * @param {MediaType<T>} type
	 * @param {T} value
	 */
	constructor(type, value) {
		this.type = type;
		this.value = value;
	}
	async saveAndHash() {
		let blob = await this.type.save(this.value);
		let hash = await BlobStore.save(blob);
		return new MediaValueHash(this.type, hash);
	}
	async previewImageURL() {
		let blob = await this.type.previewImageBlob(this.value);
		let url = URL.createObjectURL(blob);
		return url;
	}
	/**
	 * @template U
	 * @param {MediaType<U>} targetType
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
/**
 * The ID should uniquely identify this output, taking into account the config state, type of this output, and any other output-specific information.
 * @template T
 * @typedef {{ type: MediaType<T>, id: string, exec: (inputs: MediaValue<?>[]) => Progress<MediaValue<T>> }} MediaOperatorDefinedOutput
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @typedef {{ defaultConfig: () => T, slowSetup: (config: T) => Promise<V>, getInputs: (config: T & V) => MediaType<?>[], getOutputs: (config: T & V) => MediaOperatorDefinedOutput<?>[], configEquals: (a: T & V, b: T & V) => boolean, makePreviewElement: (config: T & V) => HTMLElement }} MediaOperatorDefinition
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 * @typedef {{ config: T, slowSetupStatus: true, setupResult: T & V, inputTypes: MediaType<?>[], outputs: (MediaOperatorDefinedOutput<?> & { currentValue: MediaValueHash<?> | null })[] }} CompleteMOIState
 */
/**
 * @template {Object} T Saved config type
 * @template {Object} V Generated config type
 */
class MediaOperatorInstance {
	/** @type {Map<string, MediaValue<?>>} */
	static GLOBAL_OUTPUT_RESULT_CACHE = new Map(); // map key format: "{operator_id}..{inputhash1}.{inputhash2}.{inputhash3}" etc
	/**
	 * @param {MediaCreatorApp} app
	 * @param {{ x: number, y: number }} pos
	 * @param {MediaOperatorDefinition<T, V>} operator
	 */
	constructor(app, pos, operator) {
		this.app = app;
		this.pos = pos;
		this.operator = operator;
		/** @type {{ config: T, slowSetupStatus: false | Promise<CompleteMOIState<T, V>> } | CompleteMOIState<T, V>} */
		this.currentState = {
			config: operator.defaultConfig(),
			slowSetupStatus: false
		};
		this.element = MediaOperatorInstance.createElement();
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
	updateElementPreviewAndInputsAndOutputs() {
		if (this.currentState.slowSetupStatus != true) {
			this.element.parent.style.filter = "brightness(0.5)";
			return;
		} else {
			this.element.parent.style.filter = "";
		}
		// preview
		[...this.element.mainContainer.children].forEach((v) => v.remove());
		this.element.mainContainer.appendChild(this.operator.makePreviewElement(this.currentState.setupResult));
		// inputs
		[...this.element.inputContainer.children].forEach((v) => v.remove());
		for (let input of this.operator.getInputs(this.currentState.setupResult)) {
			// make element for this input
			let a = input.getAppearance();
			let e = this.element.inputContainer.appendChild(document.createElement("div"));
			e.setAttribute("style", `border-top-left-radius: 0.5em; border-top-right-radius: 0.5em; background: ${a.color}; color: ${a.whiteText ? "white" : "black"}; padding: 0.5em;`);
			e.textContent = a.text;
		}
		// outputs
		[...this.element.outputContainer.children].forEach((v) => v.remove());
		for (let [idx, output] of this.operator.getOutputs(this.currentState.setupResult).entries()) {
			// make element for this output
			let a = output.type.getAppearance();
			let e = this.element.outputContainer.appendChild(document.createElement("div"));
			e.innerHTML = `<div style="background: ${a.color}; color: ${a.whiteText ? "white" : "black"}; padding: 0.5em;"></div><div style="border-bottom-left-radius: 0.5em; border-bottom-right-radius: 0.5em; background: color-mix(in srgb, ${a.color}, black); padding: 0.5em; display: flex; flex-direction: row; justify-content: space-evenly;"><button class="theme-btn">R</button><button class="theme-btn">X</button><img style="height: 1em;"><button class="theme-btn">E</button></div>`;
			e.children[0].textContent = a.text;
			// recalc button
			e.children[1].children[0].addEventListener("click", () => this.app.requestTaskUpdateOutputValue(this, idx));
			// output
			let outputValue = this.currentState.outputs[idx].currentValue;
			if (outputValue != null) {
				// x button
				e.children[1].children[1].addEventListener("click", () => {
					if (this.currentState.slowSetupStatus == true) {
						// Remove output value
						this.currentState.outputs[idx].currentValue = null;
						// Update
						this.updateElementPreviewAndInputsAndOutputs();
						this.updateElementPos();
					}
				});
				// display
				outputValue.getParsedValue().then((v) => {
					v.previewImageURL().then((url) => {
						e.children[1].children[2].setAttribute("src", url);
					});
					// open popup button
					e.children[1].children[3].addEventListener("click", () => {
						console.log("todo: display MediaValue in popup", v);
					});
				});
			} else {
				e.children[1].children[1].remove();
				e.children[1].children[1].remove();
				e.children[1].children[1].remove();
			}
		}
	}
	/** @returns {Promise<CompleteMOIState<T, V>>} */
	requestCompleteState() {
		if (this.currentState.slowSetupStatus == true) return Promise.resolve(this.currentState);
		if (this.currentState.slowSetupStatus == false) {
			// Initiate slow setup
			return this.currentState.slowSetupStatus = (async () => {
				let generatedConfig = await this.operator.slowSetup(this.currentState.config);
				let setupResult = Object.assign({}, this.currentState.config, generatedConfig);
				this.currentState = {
					config: this.currentState.config,
					slowSetupStatus: true,
					setupResult,
					inputTypes: this.operator.getInputs(setupResult),
					outputs: this.operator.getOutputs(setupResult).map((v) => Object.assign(v, { currentValue: null }))
				};
				this.updateElementPreviewAndInputsAndOutputs();
				this.updateElementPos();
				return this.currentState;
			})();
		} else return this.currentState.slowSetupStatus;
	}
	/**
	 * @param {MediaValueHash<?>[]} inputs
	 * @param {number} outputIdx
	 * @returns {Progress<MediaValueHash<?>>}
	 */
	getOutputValue(inputs, outputIdx) { let p = new Progress(); (async () => {
		// get complete state
		let completeState = await this.requestCompleteState();
		let output = completeState.outputs[outputIdx];
		// [TODO] check for cached output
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
		// compute output value
		let outputValue = output.exec(inputValues);
		p.trackProgress(outputValue, (pv) => (1 - outputTime) + (outputTime * pv));
		outputValue.then((value) => value.saveAndHash().then((v) => {
			// [TODO] Cache the result
			p.setResult(v);
		}));
	})(); return p; }
}
