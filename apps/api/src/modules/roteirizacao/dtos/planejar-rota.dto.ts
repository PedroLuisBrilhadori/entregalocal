import {
  ArrayMaxSize,
  IsArray,
  IsLatitude,
  IsLongitude,
  IsString,
  IsUUID,
} from 'class-validator';

export class PlanejarRotaDto {
  @IsUUID()
  empresaId!: string;

  @IsUUID()
  entregadorId!: string;

  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  pedidoIds!: string[];

  /** origem = endereço da loja */
  @IsLatitude()
  origemLat!: number;

  @IsLongitude()
  origemLon!: number;
}
