module.exports = function (self) {
	const definitions = {
		'cy-rcp-pvw': {
			name: 'CY RCP Preview',
		},
	}

	for (const camera of self.cameras.values()) {
		definitions[`cy-rcp-camera-${camera.number}`] = {
			name: `Camera ${camera.number} Selected`,
		}
	}

	self.setVariableDefinitions(definitions)
}