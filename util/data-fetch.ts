import { FetchType, jsonFetchWrapper } from "@/submodules/javascript-functions/basic-fetch";
import axios from "axios";
import type { OAuth2ConsentSession } from "@ory/hydra-client";
import {
    consentSessionsToConnectedApplications,
    HydraConnectedApplication,
} from "@/util/hydra-connected-applications.helper";

const BACKEND_BASE_URI = '/refinery-gateway';
export const organizationEndpoint = `${BACKEND_BASE_URI}/api/v1/organization`;

export type { HydraConnectedApplication };


// Connected applications (Hydra consent sessions) of the signed-in user. cognition-gateway resolves
// the subject from the session itself, so only the current user's consents can be listed/revoked.
const connectedApplicationsEndpoint = "/cognition-gateway/api/v1/hydra/consent-sessions";

export async function fetchHydraConnectedApplicationsForCurrentUser(): Promise<HydraConnectedApplication[]> {
    const { data } = await axios.get<OAuth2ConsentSession[]>(connectedApplicationsEndpoint, { withCredentials: true });
    return consentSessionsToConnectedApplications(data ?? []);
}

export async function revokeHydraOAuth2GrantsForClient(clientId: string): Promise<void> {
    await axios.delete(`${connectedApplicationsEndpoint}/${encodeURIComponent(clientId)}`, { withCredentials: true });
}


export function getUserInfoExtended(onResult: (result: any) => void) {
    const finalUrl = `${organizationEndpoint}/get-user-info-extended`;
    jsonFetchWrapper(finalUrl, FetchType.GET, onResult);
}

export function getAllActiveAdminMessages(onResult: (result: any) => void) {
    const finalUrl = `${organizationEndpoint}/all-active-admin-messages`
    jsonFetchWrapper(finalUrl, FetchType.GET, onResult)
}