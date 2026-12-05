import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

// État écrit par le service de mise à jour du serveur.
export interface UpdateStatus {
  state: 'checked' | 'running' | 'succeeded' | 'failed';
  step: 'check' | 'refused' | 'backup' | 'deploy';
  // Version en service, dernière version publiée et version visée ; null si inconnue.
  current: string | null;
  latest: string | null;
  target: string | null;
  at: string;
}

export interface UpdateOverview {
  // Faux là où le service de mise à jour n'est pas installé.
  available: boolean;
  // Demande déposée que le serveur n'a pas encore prise en charge.
  pending: 'check' | 'update' | null;
  status: UpdateStatus | null;
  // Où en est le déploiement, tant qu'il tourne ou s'il a échoué ; null sinon.
  deployStep: 'fetch' | 'build' | 'migrate' | 'restart' | 'health' | null;
  // Fin de la sortie de la dernière exécution, après un échec.
  log: string[];
}

const URL = '/api/updates';

// Vrai si la première version (v1.2.3) est strictement plus récente que la seconde.
export function isNewer(version: string, other: string): boolean {
  const [a, b] = [version, other].map((value) => value.slice(1).split('.').map(Number));
  const rank = a.findIndex((part, index) => part !== b[index]);
  return rank >= 0 && a[rank] > b[rank];
}

// Mise à jour de l'application : l'API dépose une demande, le serveur l'exécute.
@Injectable({ providedIn: 'root' })
export class UpdateService {
  private readonly http = inject(HttpClient);

  overview(): Observable<UpdateOverview> {
    return this.http.get<UpdateOverview>(URL);
  }

  check(): Observable<void> {
    return this.http.post<void>(`${URL}/check`, {});
  }

  // Demande l'installation de cette version, après confirmation du mot de passe.
  update(password: string, version: string): Observable<void> {
    return this.http.post<void>(URL, { password, version });
  }
}
