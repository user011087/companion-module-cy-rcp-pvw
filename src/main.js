const { InstanceBase, Regex, InstanceStatus } = require('@companion-module/base')
const UpgradeScripts = require('./upgrades')
const UpdateActions = require('./actions')
const UpdateFeedbacks = require('./feedbacks')
const UpdateVariableDefinitions = require('./variables')
const mqtt = require('mqtt')
const WebSocket = require('ws')

class ModuleInstance extends InstanceBase {
	constructor(internal) {
		super(internal)
		this.mqttClient = undefined
		this.rcpRoot = undefined
		this.rcpType = undefined
		this.previewTopic = undefined
		this.cameras = new Map()
	}

	async init(config) {
		this.config = config

		this.updateActions()
		this.updateFeedbacks()
		this.updateVariableDefinitions()

		// Start the attempt without making Companion wait for it.
		this.connectToHost()
	}

	async connectToHost() {
		this.disconnectMqtt()
		this.previewTopic = undefined

		try {
			await this.getStatus()

			this.updateVariableDefinitions()
			this.updateCameraSelection('')
			this.connectMqtt()
		} catch (error) {
			this.updateStatus(InstanceStatus.ConnectionFailure, error.message)
			this.log('error', `Status error: ${error.message}`)
		}
	}

	getCameraVariableId(camera) {
		return `cy-rcp-camera-${camera.number}`
	}

	updateCameraSelection(previewValue) {
		const selectedCamera = previewValue.trim()
		const values = {
			'cy-rcp-pvw': selectedCamera,
		}

		for (const camera of this.cameras.values()) {
			const variableId = this.getCameraVariableId(camera)

			values[variableId] = selectedCamera !== '' && selectedCamera === camera.technicalId
		}

		this.setVariableValues(values)
	}

	getStatus() {
		const deviceIp = this.config.host.trim()
		const statusUrl = `ws://${deviceIp}/ws`

		this.log('info', `Reading status from: ${statusUrl}`)

		return new Promise((resolve, reject) => {
			const socket = new WebSocket(statusUrl)
			let finished = false

			const finish = (error) => {
				if (finished) return

				finished = true
				clearTimeout(timeout)

				if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
					socket.close()
				}

				if (error) {
					reject(error)
				} else {
					resolve()
				}
			}

			const timeout = setTimeout(() => {
				finish(new Error('Status request timed out'))
			}, 10000)

			socket.on('message', (data) => {
				try {
					const status = JSON.parse(data.toString())
					const elements = status.elements || []

					const rcpElement = elements.find(
						(element) => element.module === 'CyElement.Rcp' && element.properties?.link === 'ours',
					)

					const cameraElements = elements.filter(
						(element) =>
							element.module === 'CyElement.Camera' &&
							element.build !== false &&
							element.properties?.prefix &&
							element.properties?.number !== undefined,
					)

					if (!rcpElement || cameraElements.length === 0) {
						finish(new Error('No RCP or camera elements found in status'))
						return
					}

					this.rcpType = rcpElement.properties.huid

					this.rcpRoot = cameraElements[0].properties.prefix.split('/')[0]

					this.cameras = new Map()

					for (const element of cameraElements) {
						const camera = {
							technicalId: element.key,
							number: element.properties.number,
							prefix: element.properties.prefix,
						}

						this.cameras.set(camera.technicalId, camera)

						this.log(
							'info',
							`Camera found: ${camera.technicalId} | ` + `number: ${camera.number} | ` + `prefix: ${camera.prefix}`,
						)
					}

					this.previewTopic = `${this.rcpRoot}/${this.rcpType}` + '/rcp/status/volatile/preview'

					this.log('info', `RCP root: ${this.rcpRoot}`)
					this.log('info', `RCP type: ${this.rcpType}`)
					this.log('info', `Preview topic: ${this.previewTopic}`)

					finish()
				} catch (error) {
					finish(error)
				}
			})

			socket.on('error', (error) => {
				finish(error)
			})
		})
	}

	connectMqtt() {
		const deviceIp = this.config.host.trim()

		if (!deviceIp || !this.previewTopic) {
			this.updateStatus(InstanceStatus.ConnectionFailure, 'RCP IP address or preview topic is missing')
			return
		}

		const brokerUrl = `ws://${deviceIp}:9001`

		this.updateStatus(InstanceStatus.Connecting)

		const client = mqtt.connect(brokerUrl, {
			clientId: `companion-${Math.random().toString(16).slice(2, 10)}`,
			clean: true,
			reconnectPeriod: 1000,
			connectTimeout: 10000,
		})

		this.mqttClient = client

		client.on('connect', () => {
			this.updateStatus(InstanceStatus.Ok)
			this.log('info', `Connected to MQTT broker: ${brokerUrl}`)

			client.subscribe(this.previewTopic, (error) => {
				if (error) {
					this.log('error', `Subscribe error: ${error.message}`)
				} else {
					this.log('info', `Subscribed to: ${this.previewTopic}`)
				}
			})
		})

		client.on('message', (topic, message) => {
			if (topic !== this.previewTopic) return

			const value = message.toString().trim()

			this.log('debug', `Preview message: ${value}`)

			this.updateCameraSelection(value)
		})

		client.on('reconnect', () => {
			this.updateStatus(InstanceStatus.Connecting)
			this.log('debug', 'Reconnecting to MQTT broker')
		})

		client.on('error', (error) => {
			this.updateStatus(InstanceStatus.ConnectionFailure, error.message)
			this.log('error', `MQTT error: ${error.message}`)
		})

		client.on('close', () => {
			this.log('debug', 'MQTT connection closed')
		})
	}

	// When module gets deleted
	async destroy() {
		this.disconnectMqtt()
		this.log('debug', 'destroy')
	}

	async configUpdated(config) {
		this.config = config
		this.connectToHost()
	}

	disconnectMqtt() {
		if (this.mqttClient) {
			this.mqttClient.end(true)
			this.mqttClient = undefined
		}
	}

	// Return config fields for web config
	getConfigFields() {
		return [
			{
				type: 'textinput',
				id: 'host',
				label: 'RCP IP address',
				width: 24,
				default: '192.168.11.213',
			},
		]
	}

	updateActions() {
		UpdateActions(this)
	}

	updateFeedbacks() {
		UpdateFeedbacks(this)
	}

	updateVariableDefinitions() {
		UpdateVariableDefinitions(this)
	}
}

module.exports = ModuleInstance
module.exports.UpgradeScripts = UpgradeScripts
