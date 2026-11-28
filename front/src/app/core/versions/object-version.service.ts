import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { VersionOrigin } from '../../features/cours/versions/course-version.service';

// Version précédente d'un terme, d'un outil ou d'une commande : son état juste avant une
// écriture qui ne venait pas de l'éditeur, ou l'inscription de sa création par l'IA.
export interface ObjectVersion {
  id: number;
  origin: VersionOrigin;
  // Nom de l'objet au moment où la version a été gardée.
  label: string;
  createdAt: string;
  restorable: boolean;
}

@Injectable({ providedIn: 'root' })
export class ObjectVersionService {
  private readonly http = inject(HttpClient);

  // De la plus récente à la plus ancienne. api : adresse des versions de l'objet.
  list(api: string): Observable<ObjectVersion[]> {
    return this.http.get<ObjectVersion[]>(api);
  }

  restore(api: string, versionId: number): Observable<unknown> {
    return this.http.post(`${api}/${versionId}/restore`, {});
  }
}
