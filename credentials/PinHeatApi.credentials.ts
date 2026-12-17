import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class PinHeatApi implements ICredentialType {
	name = 'pinHeatApi';

	displayName = 'PinHeat API';

	icon: Icon = { light: 'file:../icons/pinheat.svg', dark: 'file:../icons/pinheat.dark.svg' };

	documentationUrl = 'https://pinheat.com/docs/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description: 'Create one under API keys in the PinHeat dashboard. Keys start with ph_live_.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://pinheat.com',
			url: '/api/v1/account',
			method: 'GET',
		},
	};
}
