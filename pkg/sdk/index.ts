import { Configuration as KratosConfiguration, FrontendApi } from '@ory/kratos-client';

const ory = new FrontendApi(
    new KratosConfiguration({
        basePath: '/.ory/kratos/public/',
        baseOptions: {
            withCredentials: true,
        }
    })
);

export default ory;
